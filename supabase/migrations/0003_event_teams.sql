-- 스테이지 진행과 팀 기능. 0002_admin.sql 다음에 SQL Editor에서 한 번 실행합니다.
-- 실행하면 게임은 사회자가 /host에서 시작한 동안에만 참여할 수 있습니다. 앱 배포와 함께 적용하세요.

-- ── 테이블 ────────────────────────────────────────────────

alter table public.games
  add column mode text not null default 'individual' check (mode in ('individual', 'team'));

insert into public.games (id, title, description, max_attempts, target_value, config, mode, sort_order)
values ('tug-of-war', '팀 줄다리기', '우리 팀의 힘을 모아 줄을 당기세요.', 1, 0, '{}', 'team', 2);

-- 진행 순서. 게임을 추가하거나 순서를 바꿀 때는 이 테이블만 수정한다.
create table public.stages (
  id text primary key,
  kind text not null check (kind in ('lobby', 'game', 'final')),
  game_id text unique references public.games (id) on delete cascade,
  title text not null,
  sort_order int not null unique,
  check ((kind = 'game') = (game_id is not null))
);

insert into public.stages (id, kind, game_id, title, sort_order) values
  ('lobby', 'lobby', null, '대기', 10),
  ('stopwatch-777', 'game', 'stopwatch-777', '7.77 스탑워치', 20),
  ('tug-of-war', 'game', 'tug-of-war', '팀 줄다리기', 30),
  ('final', 'final', null, '최종 결과', 40);

-- 행사 전체 상태 (항상 1행)
create table public.event_state (
  id boolean primary key default true check (id),
  stage_id text not null references public.stages (id),
  phase text not null default 'ready' check (phase in ('ready', 'live', 'ended')),
  version bigint not null default 1,      -- 상태가 바뀔 때마다 증가
  reset_no int not null default 0,        -- 전체 초기화 횟수
  updated_at timestamptz not null default clock_timestamp()
);
insert into public.event_state (stage_id) values ('lobby');

-- 스테이지별 종료·공개 기록. 공개 전 승자가 보이지 않도록 직접 조회는 막는다.
create table public.stage_runs (
  stage_id text primary key references public.stages (id) on delete cascade,
  ended_at timestamptz not null,
  revealed_at timestamptz,
  winner_team text check (winner_team in ('A', 'B'))
);

create table public.team_emails (
  email text primary key check (email = lower(btrim(email)) and email like '%_@_%'),
  team text not null check (team in ('A', 'B'))
);

-- 관리자가 로그인한 사용자를 직접 배정한 팀. 이메일 배정보다 우선한다.
create table public.team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  team text not null check (team in ('A', 'B'))
);

create table public.admin_emails (
  email text primary key check (email = lower(btrim(email)))
);

alter table public.stages enable row level security;
alter table public.event_state enable row level security;
alter table public.stage_runs enable row level security;
alter table public.team_emails enable row level security;
alter table public.team_members enable row level security;
alter table public.admin_emails enable row level security;

revoke all on public.stages, public.event_state, public.stage_runs,
  public.team_emails, public.team_members, public.admin_emails from anon, authenticated;
grant select on public.stages, public.event_state to authenticated;
create policy "read stages" on public.stages for select to authenticated using (true);
create policy "read event state" on public.event_state for select to authenticated using (true);

alter publication supabase_realtime add table public.event_state;

-- ── 팀·관리자 판별 ────────────────────────────────────────

-- 이메일 배정은 확인된 이메일에만 적용한다.
create function public.team_of(p_user_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select m.team from public.team_members m where m.user_id = p_user_id),
    (select t.team from auth.users u join public.team_emails t on t.email = lower(u.email)
      where u.id = p_user_id and u.email_confirmed_at is not null)
  );
$$;

create function public.my_team()
returns text
language sql stable security definer set search_path = ''
as $$ select public.team_of(auth.uid()); $$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
      or exists (select 1 from auth.users u join public.admin_emails e on e.email = lower(u.email)
                  where u.id = auth.uid() and u.email_confirmed_at is not null);
$$;

-- ── 조회 ──────────────────────────────────────────────────

create function public.get_event_state()
returns table (
  stage_id text, kind text, game_id text, title text, phase text,
  revealed boolean, winner_team text, next_title text,
  version bigint, reset_no int
)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.kind, s.game_id, s.title, e.phase,
         r.revealed_at is not null,
         case when r.revealed_at is not null or public.is_admin() then r.winner_team end,
         (select n.title from public.stages n
           where n.kind = 'game' and n.sort_order > s.sort_order
           order by n.sort_order limit 1),
         e.version, e.reset_no
    from public.event_state e
    join public.stages s on s.id = e.stage_id
    left join public.stage_runs r on r.stage_id = s.id;
$$;

-- 공개한 스테이지만 합산한다. 개인전: 팀 배정자 순위로 1위 20점 … 20위 1점. 팀전: 승리 팀 30점.
create function public.get_team_scores()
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
    select t.team,
           row_number() over (partition by sc.game_id order by sc.rank_value, sc.achieved_at, sc.user_id) as place
      from public.scores sc
      join revealed v on v.game_id = sc.game_id and v.mode = 'individual'
      cross join lateral (select public.team_of(sc.user_id) as team) t
     where t.team is not null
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

-- ── 도전 시작·정지: 진행 중인 스테이지만 허용 ─────────────

create or replace function public.start_attempt(p_game_id text)
returns table (attempt_id uuid, attempts_used int, max_attempts int)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_game public.games;
  v_used int;
  v_id uuid;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid) then
    raise exception 'NAME_REQUIRED';
  end if;
  if public.team_of(v_uid) is null then raise exception 'TEAM_REQUIRED'; end if;
  select * into v_game from public.games g where g.id = p_game_id;
  if not found then raise exception 'GAME_NOT_FOUND'; end if;
  if v_game.mode <> 'individual' then raise exception 'GAME_CLOSED'; end if;

  -- 사회자의 종료 처리와 순서를 맞춘다.
  perform 1 from public.event_state e for share;
  if not exists (
    select 1 from public.event_state e join public.stages s on s.id = e.stage_id
     where s.game_id = p_game_id and e.phase = 'live'
  ) then
    raise exception 'GAME_CLOSED';
  end if;

  -- 같은 사용자의 동시 요청(여러 탭)을 직렬화
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_game_id, 0));

  select count(*) into v_used from public.attempts a
   where a.game_id = p_game_id and a.user_id = v_uid;
  if v_used >= v_game.max_attempts then raise exception 'NO_ATTEMPTS_LEFT'; end if;

  update public.attempts a set status = 'abandoned'
   where a.game_id = p_game_id and a.user_id = v_uid and a.status = 'running';

  insert into public.attempts (game_id, user_id, attempt_no, started_at)
  values (p_game_id, v_uid,
          (select coalesce(max(a.attempt_no), 0) + 1 from public.attempts a
            where a.game_id = p_game_id and a.user_id = v_uid),
          clock_timestamp())
  returning id into v_id;

  return query select v_id, v_used + 1, v_game.max_attempts;
end $$;

create or replace function public.stop_attempt(p_attempt_id uuid, p_client_ms int)
returns table (status text, result_value int, server_elapsed_ms int)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz;
  v_uid uuid := auth.uid();
  v_a public.attempts;
  v_config jsonb;
  v_server int;
  v_ok boolean;
begin
  v_now := clock_timestamp();
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_client_ms is null or p_client_ms < 0 then raise exception 'INVALID_TIME'; end if;

  perform 1 from public.event_state e for share;

  select * into v_a from public.attempts a
   where a.id = p_attempt_id and a.user_id = v_uid
   for update;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;

  -- 응답을 못 받아 재전송한 경우: 처음 판정 결과를 그대로 돌려준다.
  if v_a.status in ('valid', 'rejected') and v_a.client_elapsed_ms = p_client_ms then
    return query select v_a.status, v_a.result_value, v_a.server_elapsed_ms;
    return;
  end if;
  if v_a.status <> 'running' then raise exception 'ATTEMPT_CLOSED'; end if;

  -- 진행 중이거나, 종료 전에 시작한 도전이 종료 후 15초 안에 도착한 경우만 받는다.
  if not exists (
    select 1 from public.stages s
      left join public.event_state e on e.stage_id = s.id
      left join public.stage_runs r on r.stage_id = s.id
     where s.game_id = v_a.game_id
       and (e.phase = 'live'
            or (v_a.started_at <= r.ended_at and v_now <= r.ended_at + interval '15 seconds'))
  ) then
    raise exception 'STAGE_CLOSED';
  end if;

  select g.config into v_config from public.games g where g.id = v_a.game_id;
  v_server := least(floor(extract(epoch from (v_now - v_a.started_at)) * 1000), 2000000000)::int;
  v_ok := v_server - p_client_ms >= -coalesce((v_config ->> 'early_slack_ms')::int, 100)
      and v_server - p_client_ms <= coalesce((v_config ->> 'max_lag_ms')::int, 800)
      and p_client_ms <= coalesce((v_config ->> 'max_duration_ms')::int, 60000);

  update public.attempts a
     set stopped_at = v_now,
         server_elapsed_ms = v_server,
         client_elapsed_ms = p_client_ms,
         result_value = p_client_ms / 10,   -- 0.01초 단위 버림 (화면 표시와 동일)
         status = case when v_ok then 'valid' else 'rejected' end
   where a.id = v_a.id
   returning * into v_a;

  if v_ok then perform public.record_score(v_a); end if;

  return query select v_a.status, v_a.result_value, v_a.server_elapsed_ms;
end $$;

-- ── 사회자 ────────────────────────────────────────────────

-- 게임별 추가 동작. 필요한 게임의 마이그레이션에서 다시 정의한다.
create function public.on_stage_start(p_stage_id text) returns void
language plpgsql security definer set search_path = '' as $$ begin end $$;
create function public.on_stage_end(p_stage_id text) returns void
language plpgsql security definer set search_path = '' as $$ begin end $$;
create function public.on_event_reset() returns void
language plpgsql security definer set search_path = '' as $$ begin end $$;

-- p_version이 현재와 다르면 거부한다. (두 번 눌러 스테이지가 건너뛰는 것을 방지)
create function public.host_action(p_action text, p_version bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_state public.event_state;
  v_stage public.stages;
  v_target public.stages;
  v_mode text;
  v_run public.stage_runs;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select * into v_state from public.event_state e for update;
  if v_state.version is distinct from p_version then raise exception 'STALE_STATE'; end if;
  select * into v_stage from public.stages s where s.id = v_state.stage_id;
  select g.mode into v_mode from public.games g where g.id = v_stage.game_id;

  if p_action in ('next', 'prev') then
    if v_state.phase = 'live' then raise exception 'STAGE_LIVE'; end if;
    if p_action = 'next' then
      select * into v_target from public.stages s
       where s.sort_order > v_stage.sort_order order by s.sort_order limit 1;
    else
      select * into v_target from public.stages s
       where s.sort_order < v_stage.sort_order order by s.sort_order desc limit 1;
    end if;
    if v_target.id is null then raise exception 'NO_STAGE'; end if;
    v_state.stage_id := v_target.id;
    v_state.phase := case
      when exists (select 1 from public.stage_runs r where r.stage_id = v_target.id) then 'ended'
      else 'ready' end;

  elsif p_action = 'start' then
    if v_stage.kind <> 'game' or v_state.phase = 'live' then raise exception 'INVALID_ACTION'; end if;
    delete from public.stage_runs r where r.stage_id = v_stage.id;  -- 다시 시작하면 공개 취소
    v_state.phase := 'live';
    perform public.on_stage_start(v_stage.id);

  elsif p_action = 'end' then
    if v_state.phase <> 'live' then raise exception 'INVALID_ACTION'; end if;
    insert into public.stage_runs (stage_id, ended_at) values (v_stage.id, clock_timestamp())
    on conflict (stage_id) do update set ended_at = excluded.ended_at;
    v_state.phase := 'ended';
    perform public.on_stage_end(v_stage.id);

  elsif p_action = 'reveal' then
    select * into v_run from public.stage_runs r where r.stage_id = v_stage.id;
    if v_state.phase <> 'ended' or v_run.stage_id is null or v_run.revealed_at is not null then
      raise exception 'INVALID_ACTION';
    end if;
    if v_mode = 'team' and v_run.winner_team is null then raise exception 'NO_WINNER'; end if;
    -- 종료 직전에 시작한 도전의 제출을 기다린다.
    if v_mode = 'individual'
       and clock_timestamp() <= v_run.ended_at + interval '15 seconds'
       and exists (select 1 from public.attempts a
                    where a.game_id = v_stage.game_id and a.status = 'running'
                      and a.started_at <= v_run.ended_at
                      and a.started_at > v_run.ended_at - interval '60 seconds') then
      raise exception 'STILL_SUBMITTING';
    end if;
    update public.stage_runs r set revealed_at = clock_timestamp() where r.stage_id = v_stage.id;

  else
    raise exception 'INVALID_ACTION';
  end if;

  update public.event_state e
     set stage_id = v_state.stage_id, phase = v_state.phase,
         version = e.version + 1, updated_at = clock_timestamp()
   where e.id;
end $$;

-- 팀전 승자 직접 지정 (게임을 앱에서 진행할 수 없을 때)
create function public.host_set_winner(p_team text, p_version bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_state public.event_state;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_team is null or p_team not in ('A', 'B') then raise exception 'INVALID_TEAM'; end if;
  select * into v_state from public.event_state e for update;
  if v_state.version is distinct from p_version then raise exception 'STALE_STATE'; end if;

  update public.stage_runs r set winner_team = p_team
    from public.stages s join public.games g on g.id = s.game_id
   where r.stage_id = v_state.stage_id and s.id = r.stage_id and g.mode = 'team'
     and v_state.phase = 'ended' and r.revealed_at is null;
  if not found then raise exception 'INVALID_ACTION'; end if;

  update public.event_state e set version = e.version + 1, updated_at = clock_timestamp() where e.id;
end $$;

-- 리허설용: 모든 기록과 결과를 지우고 첫 스테이지로. 이름과 팀 배정은 유지한다.
create function public.host_reset_all()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform 1 from public.event_state e for update;
  perform public.on_event_reset();
  delete from public.attempts where true;
  delete from public.scores where true;
  delete from public.stage_runs where true;
  update public.event_state e
     set stage_id = (select s.id from public.stages s order by s.sort_order limit 1),
         phase = 'ready', version = e.version + 1, reset_no = e.reset_no + 1,
         updated_at = clock_timestamp()
   where e.id;
end $$;

-- ── 팀 배정 관리 ──────────────────────────────────────────

-- p_entries: [{"email": "...", "team": "A"}]
create function public.admin_set_team_emails(p_entries jsonb)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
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
  return v_count;
end $$;

create function public.admin_remove_team_email(p_email text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  delete from public.team_emails t where t.email = lower(btrim(p_email));
end $$;

-- p_team이 null이면 직접 배정을 해제한다. (이메일 배정이 있으면 그 팀이 된다.)
create function public.admin_set_member_team(p_user_id uuid, p_team text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_team is null then
    delete from public.team_members m where m.user_id = p_user_id;
  else
    insert into public.team_members (user_id, team) values (p_user_id, p_team)
    on conflict (user_id) do update set team = excluded.team;
  end if;
end $$;

-- 로그인한 적이 있는 사용자
create function public.admin_users()
returns table (user_id uuid, display_name text, email text, team text, assigned_directly boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
    select u.id, p.display_name, u.email::text, public.team_of(u.id),
           exists (select 1 from public.team_members m where m.user_id = u.id)
      from auth.users u
      left join public.profiles p on p.id = u.id
     order by p.display_name nulls last, u.email;
end $$;

create function public.admin_team_emails()
returns table (email text, team text, signed_in boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
    select t.email, t.team,
           exists (select 1 from auth.users u where lower(u.email) = t.email)
      from public.team_emails t
     order by t.team, t.email;
end $$;

revoke execute on function
  public.team_of(uuid),
  public.my_team(),
  public.get_event_state(),
  public.get_team_scores(),
  public.on_stage_start(text),
  public.on_stage_end(text),
  public.on_event_reset(),
  public.host_action(text, bigint),
  public.host_set_winner(text, bigint),
  public.host_reset_all(),
  public.admin_set_team_emails(jsonb),
  public.admin_remove_team_email(text),
  public.admin_set_member_team(uuid, text),
  public.admin_users(),
  public.admin_team_emails()
from public, anon, authenticated;
grant execute on function
  public.my_team(),
  public.get_event_state(),
  public.get_team_scores(),
  public.host_action(text, bigint),
  public.host_set_winner(text, bigint),
  public.host_reset_all(),
  public.admin_set_team_emails(jsonb),
  public.admin_remove_team_email(text),
  public.admin_set_member_team(uuid, text),
  public.admin_users(),
  public.admin_team_emails()
to authenticated;
