-- 오프라인 게임. 0019_tug_auto_finalize.sql 다음에 SQL Editor에서 한 번 실행합니다. 앱 배포 전에 적용하세요.
-- - 오프라인 게임마다 스테이지가 하나씩 생기고, 릴레이 그림 퀴즈 뒤·최종 결과 앞에 놓인다.
-- - 사회자가 확정한 점수는 팀 종합 점수(미니게임 + 오프라인 + 응원)에 합산된다. 수정·취소 내역은 남긴다.
-- - 점수 가리기를 켜면 사회자가 아닌 사용자에게는 팀 순위만 보내고 점수 숫자는 보내지 않는다.
-- - 최종 결과는 사회자가 「최종 결과 발표」를 눌러야 공개된다. (발표하면 점수 가리기도 꺼진다)

-- ── 테이블 ────────────────────────────────────────────────

create table public.offline_games (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 20),
  description text not null default '' check (char_length(description) <= 60),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.offline_games enable row level security;
revoke all on public.offline_games from anon, authenticated;
grant select on public.offline_games to authenticated;
create policy "read offline games" on public.offline_games for select to authenticated using (true);

alter table public.stages drop constraint stages_kind_check;
alter table public.stages add constraint stages_kind_check check (kind in ('lobby', 'game', 'offline', 'final'));
alter table public.stages add column offline_game_id uuid unique references public.offline_games (id) on delete cascade;
alter table public.stages add constraint stages_offline_check check ((kind = 'offline') = (offline_game_id is not null));
-- 오프라인 스테이지는 100, 110, … 에 놓이고 최종 결과는 맨 뒤로 간다.
update public.stages s set sort_order = 1000 where s.id = 'final';

-- 현재 확정 점수 (게임 × 팀). 순위 입력이면 place가 있고, 직접 입력이면 null이다.
create table public.offline_scores (
  offline_game_id uuid not null references public.offline_games (id) on delete cascade,
  team text not null references public.teams (id),
  place int check (place between 1 and 8),
  points int not null check (points between -999 and 999),
  entered_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (offline_game_id, team)
);

-- 확정·수정·취소 기록. 전체 초기화 때만 지운다.
create table public.offline_score_log (
  id uuid primary key default gen_random_uuid(),
  offline_game_id uuid not null references public.offline_games (id) on delete cascade,
  action text not null check (action in ('confirm', 'edit', 'cancel')),
  method text check (method in ('rank', 'direct')),
  entries jsonb not null default '[]',
  actor uuid,
  created_at timestamptz not null default clock_timestamp()
);

-- 점수가 Realtime이나 직접 조회로 새지 않도록 두 테이블은 함수로만 읽는다.
alter table public.offline_scores enable row level security;
alter table public.offline_score_log enable row level security;
revoke all on public.offline_scores, public.offline_score_log from anon, authenticated;

alter table public.event_settings
  add column offline_placement_points int[] not null default '{80,60,45,25}'
    check (cardinality(offline_placement_points) between 1 and 8);

alter table public.event_state add column scores_hidden boolean not null default false;

-- ── 오프라인 게임 관리 (사회자) ───────────────────────────

create function public.offline_bump()
returns void
language sql security definer set search_path = ''
as $$ update public.event_state e set version = e.version + 1, updated_at = clock_timestamp() where e.id; $$;

create function public.host_offline_add(p_title text, p_description text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_order int;
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if char_length(v_title) not between 1 and 20 or char_length(v_desc) > 60 then raise exception 'INVALID_OFFLINE_GAME'; end if;
  select coalesce(max(s.sort_order), 90) + 10 into v_order from public.stages s where s.kind = 'offline';
  if v_order >= 1000 then raise exception 'INVALID_OFFLINE_GAME'; end if;
  insert into public.offline_games (title, description) values (v_title, v_desc) returning id into v_id;
  insert into public.stages (id, kind, title, sort_order, offline_game_id)
  values ('offline-' || v_id, 'offline', v_title, v_order, v_id);
  perform public.offline_bump();
  return v_id;
end $$;

create function public.host_offline_update(p_id uuid, p_title text, p_description text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_desc text := btrim(coalesce(p_description, ''));
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if char_length(v_title) not between 1 and 20 or char_length(v_desc) > 60 then raise exception 'INVALID_OFFLINE_GAME'; end if;
  update public.offline_games g set title = v_title, description = v_desc where g.id = p_id;
  if not found then raise exception 'NO_OFFLINE_GAME'; end if;
  update public.stages s set title = v_title where s.offline_game_id = p_id;
  perform public.offline_bump();
end $$;

-- 지금 스테이지이거나 확정 점수가 있으면 지우지 않는다. (실수로 점수가 사라지지 않게)
create function public.host_offline_delete(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if exists (select 1 from public.event_state e join public.stages s on s.id = e.stage_id where s.offline_game_id = p_id) then
    raise exception 'OFFLINE_CURRENT';
  end if;
  if exists (select 1 from public.offline_scores o where o.offline_game_id = p_id) then
    raise exception 'OFFLINE_HAS_SCORES';
  end if;
  delete from public.offline_games g where g.id = p_id;
  if not found then raise exception 'NO_OFFLINE_GAME'; end if;
  perform public.offline_bump();
end $$;

-- p_dir: -1 앞으로, 1 뒤로. 끝에 있으면 아무것도 하지 않는다.
create function public.host_offline_move(p_id uuid, p_dir int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me public.stages;
  v_other public.stages;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select * into v_me from public.stages s where s.offline_game_id = p_id;
  if v_me.id is null then raise exception 'NO_OFFLINE_GAME'; end if;
  if p_dir < 0 then
    select * into v_other from public.stages s
     where s.kind = 'offline' and s.sort_order < v_me.sort_order order by s.sort_order desc limit 1;
  else
    select * into v_other from public.stages s
     where s.kind = 'offline' and s.sort_order > v_me.sort_order order by s.sort_order limit 1;
  end if;
  if v_other.id is null then return; end if;
  -- sort_order는 unique라 잠시 비어 있는 값을 거쳐 맞바꾼다.
  update public.stages s set sort_order = -1 where s.id = v_me.id;
  update public.stages s set sort_order = v_me.sort_order where s.id = v_other.id;
  update public.stages s set sort_order = v_other.sort_order where s.id = v_me.id;
  perform public.offline_bump();
end $$;

-- ── 점수 확정·수정·취소 (사회자) ──────────────────────────

-- p_entries: [{"team": "A", "place": 1, "points": 80}, …] 활성 팀 전부. 직접 입력이면 place는 null.
create function public.host_offline_set_scores(p_id uuid, p_entries jsonb, p_method text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_teams int;
  v_action text;
  v_entries jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if not exists (select 1 from public.offline_games g where g.id = p_id) then raise exception 'NO_OFFLINE_GAME'; end if;
  if p_method is null or p_method not in ('rank', 'direct') then raise exception 'INVALID_POINTS'; end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then raise exception 'INVALID_POINTS'; end if;
  select count(*) into v_teams from public.teams t where t.active;

  -- 활성 팀이 한 번씩 모두 있어야 한다.
  if (select count(*) from jsonb_to_recordset(p_entries) as x (team text)) <> v_teams
     or (select count(distinct x.team) from jsonb_to_recordset(p_entries) as x (team text)
           join public.teams t on t.id = x.team and t.active) <> v_teams then
    raise exception 'INVALID_TEAM';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_entries) as x (place int, points int)
              where x.points is null or x.points not between -999 and 999
                 or (p_method = 'rank' and (x.place is null or x.place not between 1 and v_teams))) then
    raise exception 'INVALID_POINTS';
  end if;

  -- 팀 표시 순서로 정리한다. 직접 입력은 순위를 저장하지 않는다.
  select jsonb_agg(jsonb_build_object('team', x.team,
                                      'place', case when p_method = 'rank' then x.place end,
                                      'points', x.points) order by t.sort_order, t.id)
    into v_entries
    from jsonb_to_recordset(p_entries) as x (team text, place int, points int)
    join public.teams t on t.id = x.team;

  v_action := case when exists (select 1 from public.offline_scores o where o.offline_game_id = p_id) then 'edit' else 'confirm' end;
  delete from public.offline_scores o
   where o.offline_game_id = p_id
     and o.team not in (select x.team from jsonb_to_recordset(v_entries) as x (team text));
  insert into public.offline_scores (offline_game_id, team, place, points)
  select p_id, x.team, x.place, x.points from jsonb_to_recordset(v_entries) as x (team text, place int, points int)
  on conflict (offline_game_id, team) do update
    set place = excluded.place, points = excluded.points, updated_at = clock_timestamp();

  insert into public.offline_score_log (offline_game_id, action, method, entries, actor)
  values (p_id, v_action, p_method, v_entries, auth.uid());
  perform public.offline_bump();
end $$;

create function public.host_offline_cancel(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_prev jsonb;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select jsonb_agg(jsonb_build_object('team', o.team, 'place', o.place, 'points', o.points) order by t.sort_order, t.id)
    into v_prev
    from public.offline_scores o join public.teams t on t.id = o.team
   where o.offline_game_id = p_id;
  if v_prev is null then raise exception 'NO_SCORES'; end if;
  delete from public.offline_scores o where o.offline_game_id = p_id;
  insert into public.offline_score_log (offline_game_id, action, entries, actor)
  values (p_id, 'cancel', v_prev, auth.uid());
  perform public.offline_bump();
end $$;

create function public.host_offline_log(p_id uuid)
returns setof public.offline_score_log
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query select * from public.offline_score_log l where l.offline_game_id = p_id order by l.created_at desc;
end $$;

create function public.host_set_offline_points(p_points int[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_points is null or cardinality(p_points) not between 1 and 8
     or exists (select 1 from unnest(p_points) x where x is null or x < 0 or x > 999) then
    raise exception 'INVALID_POINTS';
  end if;
  update public.event_settings s set offline_placement_points = p_points where s.id;
end $$;

create function public.host_set_scores_hidden(p_hidden boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.event_state e
     set scores_hidden = coalesce(p_hidden, false), version = e.version + 1, updated_at = clock_timestamp()
   where e.id;
end $$;

-- ── 조회 ──────────────────────────────────────────────────

-- 점수 숫자를 보여 줘도 되는지: 가리기가 꺼져 있거나 사회자
create function public.scores_visible()
returns boolean
language sql stable security definer set search_path = ''
as $$ select not e.scores_hidden or public.is_admin() from public.event_state e where e.id; $$;

-- 확정한 오프라인 게임 점수. 가린 동안에는 사회자가 아니면 순위와 점수가 null이다.
create function public.get_offline_scores()
returns table (offline_game_id uuid, team text, place int, points int)
language sql stable security definer set search_path = ''
as $$
  select o.offline_game_id, o.team,
         case when public.scores_visible() then o.place end,
         case when public.scores_visible() then o.points end
    from public.offline_scores o
    join public.teams t on t.id = o.team and t.active
   order by o.offline_game_id, t.sort_order, t.id;
$$;

-- 팀 종합 = 미니게임 + 오프라인 + 응원(취소하지 않은 것). place는 동점을 같은 순위로 매긴다.
-- 가린 동안 사회자가 아니면 points는 null이고 place만 온다.
drop function public.get_team_scores();
create function public.get_team_scores()
returns table (team text, points int, place int)
language sql stable security definer set search_path = ''
as $$
  with totals as (
    select t.id, t.sort_order,
           (coalesce((select sum(g.points) from public.team_game_points() g where g.team = t.id), 0)
          + coalesce((select sum(o.points) from public.offline_scores o where o.team = t.id), 0)
          + coalesce((select sum(b.points) from public.team_bonus b where b.team = t.id and b.cancelled_at is null), 0))::int as points
      from public.teams t
     where t.active
  )
  select x.id,
         case when public.scores_visible() then x.points end,
         (rank() over (order by x.points desc))::int
    from totals x
   order by x.sort_order, x.id;
$$;

drop function public.get_event_state();
create function public.get_event_state()
returns table (
  stage_id text, kind text, game_id text, title text, phase text,
  revealed boolean, winner_team text, next_title text,
  version bigint, reset_no int, scores_hidden boolean
)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.kind, s.game_id, s.title, e.phase,
         r.revealed_at is not null,
         case when r.revealed_at is not null or public.is_admin() then r.winner_team end,
         (select n.title from public.stages n
           where n.kind = 'game' and n.sort_order > s.sort_order
           order by n.sort_order limit 1),
         e.version, e.reset_no, e.scores_hidden
    from public.event_state e
    join public.stages s on s.id = e.stage_id
    left join public.stage_runs r on r.stage_id = s.id;
$$;

-- ── 초기화 · 진행 ─────────────────────────────────────────

-- 0014와 같고, 오프라인 게임 점수·기록과 점수 가리기도 초기화한다. 오프라인 게임 목록은 남긴다.
create or replace function public.on_event_reset()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.rr_rounds where true;
  delete from public.tug_rounds where true;
  delete from public.tug_matches where true;
  delete from public.team_bonus where true;
  delete from public.offline_scores where true;
  delete from public.offline_score_log where true;
  update public.event_state e set scores_hidden = false where e.id;
end $$;

-- host_action: 0014와 같고, 최종 결과 스테이지의 'reveal'(최종 결과 발표)을 더했다.
create or replace function public.host_action(p_action text, p_version bigint)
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

  elsif p_action = 'reveal' and v_stage.kind = 'final' then
    -- 최종 결과 발표: 공개 기록을 남기고 점수 가리기를 끈다.
    if exists (select 1 from public.stage_runs r where r.stage_id = v_stage.id and r.revealed_at is not null) then
      raise exception 'INVALID_ACTION';
    end if;
    insert into public.stage_runs (stage_id, ended_at, revealed_at) values (v_stage.id, clock_timestamp(), clock_timestamp())
    on conflict (stage_id) do update set revealed_at = excluded.revealed_at;
    v_state.phase := 'ended';
    v_state.scores_hidden := false;

  elsif p_action = 'reveal' then
    select * into v_run from public.stage_runs r where r.stage_id = v_stage.id;
    if v_state.phase <> 'ended' or v_run.stage_id is null or v_run.revealed_at is not null then
      raise exception 'INVALID_ACTION';
    end if;
    -- 릴레이 그림 퀴즈는 승자 대신 라운드 점수로 정하므로 승자 없이도 공개할 수 있다.
    if v_mode = 'team' and v_run.winner_team is null
       and not exists (select 1 from public.games g where g.id = v_stage.game_id and g.config ->> 'engine' = 'relay') then
      raise exception 'NO_WINNER';
    end if;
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
     set stage_id = v_state.stage_id, phase = v_state.phase, scores_hidden = v_state.scores_hidden,
         version = e.version + 1, updated_at = clock_timestamp()
   where e.id;
end $$;

-- ── 권한 ─────────────────────────────────────────────────

revoke execute on function
  public.offline_bump(),
  public.host_offline_add(text, text),
  public.host_offline_update(uuid, text, text),
  public.host_offline_delete(uuid),
  public.host_offline_move(uuid, int),
  public.host_offline_set_scores(uuid, jsonb, text),
  public.host_offline_cancel(uuid),
  public.host_offline_log(uuid),
  public.host_set_offline_points(int[]),
  public.host_set_scores_hidden(boolean),
  public.scores_visible(),
  public.get_offline_scores(),
  public.get_team_scores(),
  public.get_event_state(),
  public.on_event_reset(),
  public.host_action(text, bigint)
from public, anon, authenticated;
grant execute on function
  public.host_offline_add(text, text),
  public.host_offline_update(uuid, text, text),
  public.host_offline_delete(uuid),
  public.host_offline_move(uuid, int),
  public.host_offline_set_scores(uuid, jsonb, text),
  public.host_offline_cancel(uuid),
  public.host_offline_log(uuid),
  public.host_set_offline_points(int[]),
  public.host_set_scores_hidden(boolean),
  public.get_offline_scores(),
  public.get_team_scores(),
  public.get_event_state(),
  public.host_action(text, bigint)
to authenticated;
