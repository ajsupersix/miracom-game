-- 팀명 설정, 미배정 참가자의 팀 직접 선택, 팀 이동 제한.
-- 0004_tug_of_war.sql 다음에 SQL Editor에서 한 번 실행합니다.

-- ── 팀 설정 ───────────────────────────────────────────────

create table public.teams (
  id text primary key check (id in ('A', 'B')),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 10),
  capacity int not null default 10 check (capacity between 1 and 100),
  updated_at timestamptz not null default clock_timestamp()   -- 이름·정원·인원이 바뀐 시각
);
insert into public.teams (id, name) values ('A', 'A팀'), ('B', 'B팀');

alter table public.teams enable row level security;
revoke all on public.teams from anon, authenticated;
grant select on public.teams to authenticated;
create policy "read teams" on public.teams for select to authenticated using (true);
alter publication supabase_realtime add table public.teams;

-- team이 null인 행은 "미배정으로 되돌림"이며 이메일 사전 배정보다 우선한다.
alter table public.team_members
  alter column team drop not null,
  add column source text not null default 'admin' check (source in ('admin', 'self'));

create or replace function public.team_of(p_user_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.team_members m where m.user_id = p_user_id)
      then (select m.team from public.team_members m where m.user_id = p_user_id)
    else (select t.team from auth.users u join public.team_emails t on t.email = lower(u.email)
           where u.id = p_user_id and u.email_confirmed_at is not null)
  end;
$$;

-- 정원에 포함되는 인원: 팀이 정해진 사용자 + 아직 로그인하지 않은 사전 배정 이메일(자리 예약)
create function public.team_size(p_team text)
returns int
language sql stable security definer set search_path = ''
as $$
  select ((select count(*) from auth.users u where public.team_of(u.id) = p_team)
        + (select count(*) from public.team_emails t
            where t.team = p_team
              and not exists (select 1 from auth.users u
                               where lower(u.email) = t.email and u.email_confirmed_at is not null)))::int;
$$;

create function public.get_teams()
returns table (team text, name text, capacity int, members int, updated_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, t.capacity, public.team_size(t.id), t.updated_at
    from public.teams t order by t.id;
$$;

-- 배정이 바뀌면 인원 표시를 갱신하도록 알린다.
create function public.touch_teams()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.teams t set updated_at = clock_timestamp() where true;
  return null;
end $$;

create trigger team_members_changed after insert or update or delete on public.team_members
  for each statement execute function public.touch_teams();
create trigger team_emails_changed after insert or update or delete on public.team_emails
  for each statement execute function public.touch_teams();

-- ── 직접 선택 ─────────────────────────────────────────────

create function public.choose_team(p_team text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_capacity int;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid) then raise exception 'NAME_REQUIRED'; end if;
  -- 동시에 눌러도 한 명씩 인원을 확인한다.
  perform pg_advisory_xact_lock(hashtextextended('team-roster', 0));
  if public.team_of(v_uid) is not null then raise exception 'ALREADY_ASSIGNED'; end if;
  select t.capacity into v_capacity from public.teams t where t.id = p_team;
  if not found then raise exception 'INVALID_TEAM'; end if;
  if public.team_size(p_team) >= v_capacity then raise exception 'TEAM_FULL'; end if;
  insert into public.team_members (user_id, team, source) values (v_uid, p_team, 'self')
  on conflict (user_id) do update set team = excluded.team, source = excluded.source;
end $$;

-- ── 팀 점수: 기록을 낸 시점의 팀에 남긴다 ─────────────────

alter table public.scores add column team text check (team in ('A', 'B'));
update public.scores s set team = public.team_of(s.user_id) where true;

create function public.stamp_score_team()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.team := public.team_of(new.user_id);
  return new;
end $$;

create trigger scores_team before insert or update of result_value on public.scores
  for each row execute function public.stamp_score_team();

create or replace function public.get_team_scores()
returns table (team text, points int)
language sql stable security definer set search_path = ''
as $$
  with revealed as (
    select s.game_id, g.mode, r.winner_team
      from public.stage_runs r
      join public.stages s on s.id = r.stage_id
      join public.games g on g.id = s.game_id
     where r.revealed_at is not null
  ),
  ranked as (
    select sc.team,
           row_number() over (partition by sc.game_id order by sc.rank_value, sc.achieved_at, sc.user_id) as place
      from public.scores sc
      join revealed v on v.game_id = sc.game_id and v.mode = 'individual'
     where sc.team is not null
  ),
  earned as (
    select ranked.team, greatest(21 - ranked.place, 0)::int as points from ranked
    union all
    select v.winner_team, 30 from revealed v where v.mode = 'team' and v.winner_team is not null
  )
  select x.team, coalesce(sum(earned.points), 0)::int
    from (values ('A'), ('B')) x (team)
    left join earned on earned.team = x.team
   group by x.team
   order by x.team;
$$;

-- ── 관리: 진행 중에는 팀 이동 불가 ────────────────────────

-- 팀이 있는 사용자의 현재 배정. 변경 전후를 비교하는 데 쓴다.
create function public.assigned_teams()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(u.id, public.team_of(u.id)) filter (where public.team_of(u.id) is not null), '{}')
    from auth.users u;
$$;

-- 진행 중에 기존 팀원의 팀이 바뀌었으면 전체 변경을 취소한다. 미배정자를 새로 배정하는 것은 허용한다.
create function public.check_team_moves(p_before jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- 사회자의 게임 시작과 순서를 맞춘다.
  perform 1 from public.event_state e for share;
  if exists (select 1 from public.event_state e where e.phase = 'live')
     and exists (select 1 from jsonb_each_text(p_before) b
                  where public.team_of(b.key::uuid) is distinct from b.value) then
    raise exception 'STAGE_LIVE';
  end if;
end $$;

create or replace function public.admin_set_team_emails(p_entries jsonb)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int;
  v_before jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-roster', 0));
  v_before := public.assigned_teams();
  insert into public.team_emails (email, team)
  select distinct on (lower(btrim(x.email))) lower(btrim(x.email)), x.team
    from jsonb_to_recordset(p_entries) as x (email text, team text)
  on conflict (email) do update set team = excluded.team;
  get diagnostics v_count = row_count;
  -- 직접 배정이 남아 있으면 새 이메일 배정이 무시되므로 지운다.
  delete from public.team_members m
   using auth.users u
   where u.id = m.user_id
     and lower(u.email) in (select lower(btrim(x.email)) from jsonb_to_recordset(p_entries) as x (email text));
  perform public.check_team_moves(v_before);
  return v_count;
end $$;

create or replace function public.admin_remove_team_email(p_email text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_before jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-roster', 0));
  v_before := public.assigned_teams();
  delete from public.team_emails t where t.email = lower(btrim(p_email));
  perform public.check_team_moves(v_before);
end $$;

-- p_team이 null이면 미배정으로 되돌린다. 정원과 관계없이 배정할 수 있다.
create or replace function public.admin_set_member_team(p_user_id uuid, p_team text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_before jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-roster', 0));
  v_before := public.assigned_teams();
  insert into public.team_members (user_id, team, source) values (p_user_id, p_team, 'admin')
  on conflict (user_id) do update set team = excluded.team, source = excluded.source;
  perform public.check_team_moves(v_before);
end $$;

-- method: email = 사전 배정, self = 직접 선택, admin = 관리자 배정, null = 미배정
drop function public.admin_users();
create function public.admin_users()
returns table (user_id uuid, display_name text, email text, team text, method text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
    select u.id, p.display_name, u.email::text, public.team_of(u.id),
           case when public.team_of(u.id) is null then null
                else coalesce((select m.source from public.team_members m where m.user_id = u.id), 'email') end
      from auth.users u
      left join public.profiles p on p.id = u.id
     order by p.display_name nulls last, u.email;
end $$;

create function public.host_set_teams(p_a_name text, p_b_name text, p_capacity int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_a text := btrim(regexp_replace(coalesce(p_a_name, ''), '\s+', ' ', 'g'));
  v_b text := btrim(regexp_replace(coalesce(p_b_name, ''), '\s+', ' ', 'g'));
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if char_length(v_a) not between 1 and 10 or char_length(v_b) not between 1 and 10 then
    raise exception 'INVALID_NAME';
  end if;
  if p_capacity is null or p_capacity not between 1 and 100 then raise exception 'INVALID_CAPACITY'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-roster', 0));
  update public.teams t
     set name = case t.id when 'A' then v_a else v_b end,
         capacity = p_capacity,
         updated_at = clock_timestamp()
   where true;
end $$;

revoke execute on function
  public.team_size(text),
  public.get_teams(),
  public.touch_teams(),
  public.choose_team(text),
  public.stamp_score_team(),
  public.assigned_teams(),
  public.check_team_moves(jsonb),
  public.admin_users(),
  public.host_set_teams(text, text, int)
from public, anon, authenticated;
grant execute on function
  public.get_teams(),
  public.choose_team(text),
  public.admin_users(),
  public.host_set_teams(text, text, int)
to authenticated;
