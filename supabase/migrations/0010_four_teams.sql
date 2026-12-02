-- 4팀 + 설정 기반 배점 + 줄다리기 토너먼트. 0009_team_bonus.sql 다음에 SQL Editor에서 한 번 실행합니다.
--
-- - teams: 팀 수·이름·정원·색·순서를 이 테이블로 관리한다. (active인 행이 참가 팀)
-- - event_settings: 배점 (줄다리기 순위별 점수, 개인전 1등 점수)
-- - tug_matches: 줄다리기 토너먼트 대진 (준결승 1·2 → 3·4위전 → 결승)
-- 실행 전에 리허설 데이터는 /host의 "전체 초기화"로 지워 두는 것을 권장합니다.

-- ── 팀 ───────────────────────────────────────────────────

-- A/B만 허용하던 제약을 모두 없애고 teams(id) 참조로 바꾼다.
do $$
declare
  c record;
begin
  for c in
    select conrelid::regclass as tbl, conname
      from pg_constraint
     where contype = 'c'
       and conrelid in ('public.teams'::regclass, 'public.team_emails'::regclass, 'public.team_members'::regclass,
                        'public.stage_runs'::regclass, 'public.tug_rounds'::regclass, 'public.tug_players'::regclass,
                        'public.scores'::regclass, 'public.team_bonus'::regclass)
       and pg_get_constraintdef(oid) like '%''A''%'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end $$;

alter table public.teams
  add column color text not null default '#8892a6' check (color ~ '^#[0-9a-fA-F]{6}$'),
  add column sort_order int not null default 0,
  add column active boolean not null default true;

update public.teams set color = '#e5484d', sort_order = 10, capacity = 8,
       name = case when name = 'A팀' then '1팀' else name end where id = 'A';
update public.teams set color = '#1f9d6b', sort_order = 20, capacity = 8,
       name = case when name = 'B팀' then '2팀' else name end where id = 'B';
insert into public.teams (id, name, capacity, color, sort_order) values
  ('C', '3팀', 8, '#2f8cf0', 30),
  ('D', '4팀', 8, '#9b5de5', 40);
alter table public.teams alter column capacity set default 8;

alter table public.team_emails add foreign key (team) references public.teams (id);
alter table public.team_members add foreign key (team) references public.teams (id);
alter table public.stage_runs add foreign key (winner_team) references public.teams (id);
alter table public.tug_rounds add foreign key (winner_team) references public.teams (id);
alter table public.tug_players add foreign key (team) references public.teams (id);
alter table public.scores add foreign key (team) references public.teams (id);
alter table public.team_bonus add foreign key (team) references public.teams (id);

-- 활성 팀만, 표시 순서대로. 색은 모든 화면이 이 값을 쓴다.
drop function public.get_teams();
create function public.get_teams()
returns table (team text, name text, capacity int, members int, updated_at timestamptz, color text, sort_order int)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, t.capacity, public.team_size(t.id), t.updated_at, t.color, t.sort_order
    from public.teams t where t.active order by t.sort_order, t.id;
$$;

-- 선택할 수 있는 팀은 활성 팀뿐이다.
create or replace function public.choose_team(p_team text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_capacity int;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid) then raise exception 'NAME_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-roster', 0));
  if public.team_of(v_uid) is not null then raise exception 'ALREADY_ASSIGNED'; end if;
  select t.capacity into v_capacity from public.teams t where t.id = p_team and t.active;
  if not found then raise exception 'INVALID_TEAM'; end if;
  if public.team_size(p_team) >= v_capacity then raise exception 'TEAM_FULL'; end if;
  insert into public.team_members (user_id, team, source) values (v_uid, p_team, 'self')
  on conflict (user_id) do update set team = excluded.team, source = excluded.source;
end $$;

-- p_names: {"A": "1팀", "B": "2팀", ...} 활성 팀 이름을 한꺼번에 바꾼다. 정원은 모든 팀 공통.
drop function public.host_set_teams(text, text, int);
create function public.host_set_teams(p_names jsonb, p_capacity int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_entry record;
  v_name text;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_names is null or jsonb_typeof(p_names) <> 'object' then raise exception 'INVALID_NAME'; end if;
  if p_capacity is null or p_capacity not between 1 and 100 then raise exception 'INVALID_CAPACITY'; end if;
  perform pg_advisory_xact_lock(hashtextextended('team-roster', 0));
  for v_entry in select k.key, k.value from jsonb_each_text(p_names) k loop
    v_name := btrim(regexp_replace(coalesce(v_entry.value, ''), '\s+', ' ', 'g'));
    if char_length(v_name) not between 1 and 10 then raise exception 'INVALID_NAME'; end if;
    update public.teams t set name = v_name, updated_at = clock_timestamp() where t.id = v_entry.key and t.active;
    if not found then raise exception 'INVALID_TEAM'; end if;
  end loop;
  if exists (select 1 from public.teams t where t.active group by lower(t.name) having count(*) > 1) then
    raise exception 'DUPLICATE_NAME';
  end if;
  update public.teams t set capacity = p_capacity, updated_at = clock_timestamp() where t.active;
end $$;

-- 응원 점수도 활성 팀에만 줄 수 있다.
create or replace function public.host_give_bonus(p_team text, p_points int, p_reason text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_reason text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_team is null or not exists (select 1 from public.teams t where t.id = p_team and t.active) then
    raise exception 'INVALID_TEAM';
  end if;
  if p_points is null or p_points = 0 or p_points not between -100 and 100 then raise exception 'INVALID_POINTS'; end if;
  if char_length(v_reason) > 30 then raise exception 'INVALID_REASON'; end if;
  insert into public.team_bonus (team, points, reason) values (p_team, p_points, v_reason) returning id into v_id;
  return v_id;
end $$;

-- 줄다리기는 토너먼트가 승자를 정하므로 직접 지정은 그 밖의 팀전에만 쓴다.
create or replace function public.host_set_winner(p_team text, p_version bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_state public.event_state;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_team is null or not exists (select 1 from public.teams t where t.id = p_team and t.active) then
    raise exception 'INVALID_TEAM';
  end if;
  select * into v_state from public.event_state e for update;
  if v_state.version is distinct from p_version then raise exception 'STALE_STATE'; end if;

  update public.stage_runs r set winner_team = p_team
    from public.stages s join public.games g on g.id = s.game_id
   where r.stage_id = v_state.stage_id and s.id = r.stage_id and g.mode = 'team'
     and g.config ->> 'engine' is distinct from 'tug'
     and v_state.phase = 'ended' and r.revealed_at is null;
  if not found then raise exception 'INVALID_ACTION'; end if;

  update public.event_state e set version = e.version + 1, updated_at = clock_timestamp() where e.id;
end $$;

-- ── 배점 설정 ────────────────────────────────────────────

create table public.event_settings (
  id boolean primary key default true check (id),
  -- 줄다리기 최종 순위별 점수 (1위, 2위, …)
  tug_placement_points int[] not null default '{80,60,45,25}'
    check (cardinality(tug_placement_points) >= 1 and 0 <= all (tug_placement_points)),
  -- 개인전 1등 점수. null이면 팀이 정해진 참가자 수 N (1등 N점 … N등 1점)
  individual_top_points int check (individual_top_points is null or individual_top_points between 1 and 1000)
);
insert into public.event_settings default values;

alter table public.event_settings enable row level security;
revoke all on public.event_settings from anon, authenticated;
grant select on public.event_settings to authenticated;
create policy "read event settings" on public.event_settings for select to authenticated using (true);

create function public.host_set_scoring(p_tug_points int[], p_individual_top int)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_tug_points is null or cardinality(p_tug_points) < 1 or cardinality(p_tug_points) > 8
     or exists (select 1 from unnest(p_tug_points) x where x is null or x < 0 or x > 1000) then
    raise exception 'INVALID_POINTS';
  end if;
  if p_individual_top is not null and p_individual_top not between 1 and 1000 then
    raise exception 'INVALID_POINTS';
  end if;
  update public.event_settings s
     set tug_placement_points = p_tug_points, individual_top_points = p_individual_top where s.id;
  -- 화면이 점수를 다시 읽도록 알린다.
  update public.event_state e set version = e.version + 1, updated_at = clock_timestamp() where e.id;
end $$;

-- ── 줄다리기 토너먼트 ────────────────────────────────────

create table public.tug_matches (
  slot text primary key check (slot in ('sf1', 'sf2', 'third', 'final')),
  ord int not null unique,                      -- 경기 순서
  stage_id text not null references public.stages (id) on delete cascade,
  team_a text references public.teams (id),     -- 화면의 왼쪽 팀. 3·4위전과 결승은 준결승이 끝나야 채워진다.
  team_b text references public.teams (id),
  status text not null default 'pending' check (status in ('pending', 'done')),
  winner_team text references public.teams (id),
  loser_team text references public.teams (id),
  draw_no int not null default 1,               -- 대진을 정할 때마다 증가 (대시보드 추첨 연출용)
  via_draw boolean not null default false       -- 무작위 추첨으로 정했는지
);
alter table public.tug_matches enable row level security;
revoke all on public.tug_matches from anon, authenticated;

alter table public.tug_rounds add column match_slot text references public.tug_matches (slot) on delete set null;

-- 경기 한 판의 합계. a는 그 경기의 team_a(왼쪽), b는 team_b(오른쪽).
create or replace function public.tug_totals(p_round_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'round_id', r.id,
    'match_slot', r.match_slot,
    'team_a', coalesce(m.team_a, 'A'),
    'team_b', coalesce(m.team_b, 'B'),
    'a_taps', coalesce(sum(p.taps) filter (where p.team = coalesce(m.team_a, 'A')), 0),
    'a_players', count(p.user_id) filter (where p.team = coalesce(m.team_a, 'A')),
    'b_taps', coalesce(sum(p.taps) filter (where p.team = coalesce(m.team_b, 'B')), 0),
    'b_players', count(p.user_id) filter (where p.team = coalesce(m.team_b, 'B')))
  from public.tug_rounds r
  left join public.tug_matches m on m.slot = r.match_slot
  left join public.tug_players p on p.round_id = r.id
  where r.id = p_round_id
  group by r.id, m.team_a, m.team_b;
$$;

-- 경기에 나온 두 팀만 참여할 수 있다.
create or replace function public.tug_join(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_team text := public.team_of(auth.uid());
  v_round public.tug_rounds;
  v_match public.tug_matches;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid) then raise exception 'NAME_REQUIRED'; end if;
  if v_team is null then raise exception 'TEAM_REQUIRED'; end if;
  select * into v_round from public.tug_rounds r where r.id = p_round_id for share;
  if not found or v_round.status <> 'running' or clock_timestamp() >= v_round.ends_at then
    raise exception 'ROUND_CLOSED';
  end if;
  select * into v_match from public.tug_matches m where m.slot = v_round.match_slot;
  if not found or v_team not in (v_match.team_a, v_match.team_b) then raise exception 'NOT_IN_MATCH'; end if;
  insert into public.tug_players (round_id, user_id, team, buckets)
  values (p_round_id, v_uid, v_team, array_fill(0, array[v_round.duration_s]))
  on conflict (round_id, user_id) do nothing;
  perform public.tug_broadcast(p_round_id);
end $$;

-- 판정 (내부용). 호출 전에 event_state를 잠가야 한다.
-- 승부가 나면 경기를 끝내고 다음 경기의 팀을 채운다. 동점이면 경기는 그대로 두어 다시 겨룬다.
create or replace function public.tug_decide(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.tug_rounds;
  v_t jsonb;
  v_a bigint;
  v_b bigint;
  v_winner text;
  v_loser text;
begin
  select * into v_round from public.tug_rounds r where r.id = p_round_id for update;
  if v_round.status <> 'running' then return; end if;
  v_t := public.tug_totals(p_round_id);
  v_a := (v_t ->> 'a_taps')::bigint;
  v_b := (v_t ->> 'b_taps')::bigint;
  if v_round.win_metric = 'average' then
    -- a/인원A 와 b/인원B 를 정수로 비교한다. 인원이 없는 팀은 0점.
    v_a := v_a * greatest((v_t ->> 'b_players')::int, 1);
    v_b := (v_t ->> 'b_taps')::bigint * greatest((v_t ->> 'a_players')::int, 1);
  end if;
  v_winner := case when v_a > v_b then v_t ->> 'team_a' when v_b > v_a then v_t ->> 'team_b' end;
  v_loser := case when v_winner is null then null
                  when v_winner = v_t ->> 'team_a' then v_t ->> 'team_b' else v_t ->> 'team_a' end;

  update public.tug_rounds r set status = 'done', winner_team = v_winner where r.id = p_round_id;

  if v_winner is not null and v_round.match_slot is not null then
    update public.tug_matches m set status = 'done', winner_team = v_winner, loser_team = v_loser
     where m.slot = v_round.match_slot;
    if v_round.match_slot = 'sf1' then
      update public.tug_matches m set team_a = v_winner where m.slot = 'final';
      update public.tug_matches m set team_a = v_loser where m.slot = 'third';
    elsif v_round.match_slot = 'sf2' then
      update public.tug_matches m set team_b = v_winner where m.slot = 'final';
      update public.tug_matches m set team_b = v_loser where m.slot = 'third';
    end if;
  end if;

  insert into public.stage_runs (stage_id, ended_at) values (v_round.stage_id, clock_timestamp())
  on conflict (stage_id) do update set ended_at = excluded.ended_at;

  -- 모든 경기가 끝나면 최종 순위를 확정(공개)하고 점수에 반영한다.
  if not exists (select 1 from public.tug_matches m where m.stage_id = v_round.stage_id and m.status <> 'done') then
    update public.stage_runs r
       set revealed_at = clock_timestamp(),
           winner_team = (select m.winner_team from public.tug_matches m where m.slot = 'final')
     where r.stage_id = v_round.stage_id;
  end if;
end $$;

-- 사회자가 시작: 다음 경기를 시작한다. (대진이 없거나 모두 끝났으면 오류)
create or replace function public.on_stage_start(p_stage_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_config jsonb;
  v_match public.tug_matches;
  v_start timestamptz;
  v_duration int;
  v_id uuid;
begin
  select g.config into v_config from public.stages s join public.games g on g.id = s.game_id
   where s.id = p_stage_id;
  if v_config ->> 'engine' is distinct from 'tug' then return; end if;

  select * into v_match from public.tug_matches m
   where m.stage_id = p_stage_id and m.status = 'pending' order by m.ord limit 1;
  if not found then
    if exists (select 1 from public.tug_matches m where m.stage_id = p_stage_id) then
      raise exception 'TOURNAMENT_DONE';
    end if;
    raise exception 'BRACKET_REQUIRED';
  end if;

  update public.tug_rounds r set status = 'cancelled' where r.stage_id = p_stage_id and r.status = 'running';
  v_duration := coalesce((v_config ->> 'duration_s')::int, 15);
  -- 전달 여유 1초 + 카운트다운
  v_start := clock_timestamp()
             + make_interval(secs => 1 + coalesce((v_config ->> 'countdown_s')::int, 3));
  insert into public.tug_rounds (stage_id, starts_at, ends_at, duration_s, max_taps_per_sec, win_metric, match_slot)
  values (p_stage_id, v_start, v_start + make_interval(secs => v_duration), v_duration,
          coalesce((v_config ->> 'max_taps_per_sec')::int, 15),
          coalesce(v_config ->> 'win_metric', 'average'), v_match.slot)
  returning id into v_id;
  insert into public.tug_pulse (round_id) values (v_id);
end $$;

create or replace function public.on_event_reset()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.tug_rounds where true;
  delete from public.tug_matches where true;
  delete from public.team_bonus where true;
end $$;

-- 최종 순위. 결승과 3·4위전이 모두 끝나야 나온다.
create function public.tug_placements()
returns table (team text, place int)
language sql stable security definer set search_path = ''
as $$
  select x.team, x.place
    from (
      select f.winner_team as team, 1 as place from public.tug_matches f where f.slot = 'final'
      union all select f.loser_team, 2 from public.tug_matches f where f.slot = 'final'
      union all select t.winner_team, 3 from public.tug_matches t where t.slot = 'third'
      union all select t.loser_team, 4 from public.tug_matches t where t.slot = 'third'
    ) x
   where x.team is not null
     and (select count(*) from public.tug_matches m where m.slot in ('final', 'third') and m.status = 'done') = 2;
$$;

-- 대진표. 다 끝난 경기의 결과와 (모두 끝났다면) 최종 순위를 담는다.
create function public.get_tug_bracket()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'draw_no', coalesce(max(m.draw_no), 0),
    'via_draw', coalesce(bool_or(m.via_draw), false),
    'matches', coalesce(jsonb_agg(jsonb_build_object(
        'slot', m.slot, 'ord', m.ord, 'team_a', m.team_a, 'team_b', m.team_b, 'status', m.status,
        'winner_team', m.winner_team, 'loser_team', m.loser_team) order by m.ord), '[]'::jsonb),
    'placements', coalesce((select jsonb_agg(jsonb_build_object('place', p.place, 'team', p.team) order by p.place)
                              from public.tug_placements() p), '[]'::jsonb))
  from public.tug_matches m;
$$;

-- 대진 저장 (내부용). p_teams: 준결승1 A, 준결승1 B, 준결승2 A, 준결승2 B 순서의 팀 id.
create function public.tug_apply_bracket(p_teams text[], p_via_draw boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_stage text;
  v_no int;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select s.id into v_stage from public.stages s join public.games g on g.id = s.game_id
   where g.config ->> 'engine' = 'tug' limit 1;
  if v_stage is null then raise exception 'NO_TUG_STAGE'; end if;
  if (select count(*) from public.teams t where t.active) <> 4 then raise exception 'TEAM_COUNT'; end if;
  if p_teams is null or cardinality(p_teams) <> 4
     or (select count(distinct x) from unnest(p_teams) x) <> 4
     or exists (select 1 from unnest(p_teams) x
                 where not exists (select 1 from public.teams t where t.id = x and t.active)) then
    raise exception 'INVALID_TEAM';
  end if;

  perform 1 from public.event_state e for update;
  if exists (select 1 from public.event_state e where e.stage_id = v_stage and e.phase = 'live') then
    raise exception 'STAGE_LIVE';
  end if;
  if exists (select 1 from public.tug_matches m where m.status = 'done') then raise exception 'BRACKET_LOCKED'; end if;

  v_no := coalesce((select max(m.draw_no) from public.tug_matches m), 0) + 1;
  delete from public.tug_rounds where stage_id = v_stage;
  delete from public.tug_matches where true;
  insert into public.tug_matches (slot, ord, stage_id, team_a, team_b, draw_no, via_draw) values
    ('sf1', 1, v_stage, p_teams[1], p_teams[2], v_no, p_via_draw),
    ('sf2', 2, v_stage, p_teams[3], p_teams[4], v_no, p_via_draw),
    ('third', 3, v_stage, null, null, v_no, p_via_draw),
    ('final', 4, v_stage, null, null, v_no, p_via_draw);
  update public.event_state e set version = e.version + 1, updated_at = clock_timestamp() where e.id;
end $$;

create function public.host_set_bracket(p_sf1_a text, p_sf1_b text, p_sf2_a text, p_sf2_b text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.tug_apply_bracket(array[p_sf1_a, p_sf1_b, p_sf2_a, p_sf2_b], false);
end $$;

create function public.host_draw_bracket()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform public.tug_apply_bracket(
    (select array_agg(x.id order by x.r) from (select t.id, random() as r from public.teams t where t.active) x),
    true);
end $$;

-- 토너먼트를 처음부터 다시 한다. (대진과 경기 기록을 지우고 공개를 취소)
create function public.host_reset_tug()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_stage text;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  select s.id into v_stage from public.stages s join public.games g on g.id = s.game_id
   where g.config ->> 'engine' = 'tug' limit 1;
  if v_stage is null then raise exception 'NO_TUG_STAGE'; end if;
  perform 1 from public.event_state e for update;
  if exists (select 1 from public.event_state e where e.stage_id = v_stage and e.phase = 'live') then
    raise exception 'STAGE_LIVE';
  end if;
  delete from public.tug_rounds where stage_id = v_stage;
  delete from public.tug_matches where true;
  delete from public.stage_runs where stage_id = v_stage;
  update public.event_state e
     set phase = case when e.stage_id = v_stage then 'ready' else e.phase end,
         version = e.version + 1, updated_at = clock_timestamp()
   where e.id;
end $$;

-- 줄다리기 결과: 모든 판(무승부 재경기 포함)과 대진표. winner_team은 최종 순위가 확정된 뒤에만 있다.
create or replace function public.get_tug_results(p_game_id text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'winner_team',
      (select r.winner_team from public.stage_runs r join public.stages s on s.id = r.stage_id
        where s.game_id = p_game_id and r.revealed_at is not null),
    'bracket', public.get_tug_bracket(),
    'rounds',
      coalesce((
        select jsonb_agg(
                 public.tug_totals(x.id) || jsonb_build_object(
                   'no', x.no, 'status', x.status, 'win_metric', x.win_metric, 'winner_team', x.winner_team)
                 order by x.no)
          from (
            select r.id, r.status, r.win_metric, r.winner_team,
                   row_number() over (order by r.starts_at) as no
              from public.tug_rounds r
              join public.stages s on s.id = r.stage_id and s.game_id = p_game_id
             where r.status in ('running', 'done')
          ) x
      ), '[]'::jsonb));
$$;

-- ── 점수 계산 ────────────────────────────────────────────

-- 공개한 게임별 팀 획득 점수. 모든 점수 규칙은 여기에만 있다.
-- 개인전: 팀이 정해진 참가자 전체의 순위로 1등 N점 … N등 1점 (event_settings.individual_top_points가 있으면 그 값부터), 미참여 0점.
-- 줄다리기: 최종 순위별 event_settings.tug_placement_points.
create function public.team_game_points()
returns table (game_id text, team text, points int)
language sql stable security definer set search_path = ''
as $$
  with cfg as (
    select e.tug_placement_points as tug_points, e.individual_top_points as top from public.event_settings e
  ),
  revealed as (
    select s.id as stage_id, s.game_id, g.mode, g.config
      from public.stage_runs r
      join public.stages s on s.id = r.stage_id
      join public.games g on g.id = s.game_id
     where r.revealed_at is not null
  ),
  headcount as (
    select count(*)::int as n from auth.users u where public.team_of(u.id) is not null
  ),
  ranked as (
    select v.game_id, sc.team,
           row_number() over (partition by sc.game_id order by sc.rank_value, sc.achieved_at, sc.user_id) as place
      from public.scores sc
      join revealed v on v.game_id = sc.game_id and v.mode = 'individual'
     where sc.team is not null
  ),
  earned as (
    select ranked.game_id, ranked.team,
           greatest(coalesce((select cfg.top from cfg), (select h.n from headcount h)) - ranked.place + 1, 0)::int as points
      from ranked
    union all
    select v.game_id, p.team, coalesce((select cfg.tug_points[p.place] from cfg), 0)
      from revealed v
      cross join lateral public.tug_placements() p
     where v.mode = 'team' and v.config ->> 'engine' = 'tug'
  )
  select earned.game_id, earned.team, sum(earned.points)::int
    from earned group by earned.game_id, earned.team;
$$;

-- 팀 종합 = 게임 점수 + 응원(취소하지 않은 것). 활성 팀을 표시 순서대로 돌려준다.
create or replace function public.get_team_scores()
returns table (team text, points int)
language sql stable security definer set search_path = ''
as $$
  select t.id,
         (coalesce((select sum(g.points) from public.team_game_points() g where g.team = t.id), 0)
        + coalesce((select sum(b.points) from public.team_bonus b where b.team = t.id and b.cancelled_at is null), 0))::int
    from public.teams t
   where t.active
   order by t.sort_order, t.id;
$$;

-- 공개한 게임 × 활성 팀의 획득 점수 (팀 종합 표)
create or replace function public.get_team_game_scores()
returns table (game_id text, team text, points int)
language sql stable security definer set search_path = ''
as $$
  with pts as (select * from public.team_game_points())
  select s.game_id, t.id, coalesce(p.points, 0)::int
    from public.stage_runs r
    join public.stages s on s.id = r.stage_id
    cross join public.teams t
    left join pts p on p.game_id = s.game_id and p.team = t.id
   where r.revealed_at is not null and t.active
   order by s.game_id, t.sort_order, t.id;
$$;

-- ── 권한 ─────────────────────────────────────────────────

revoke execute on function
  public.get_teams(),
  public.choose_team(text),
  public.host_set_teams(jsonb, int),
  public.host_give_bonus(text, int, text),
  public.host_set_winner(text, bigint),
  public.host_set_scoring(int[], int),
  public.tug_totals(uuid),
  public.tug_join(uuid),
  public.tug_decide(uuid),
  public.on_stage_start(text),
  public.on_event_reset(),
  public.tug_placements(),
  public.get_tug_bracket(),
  public.tug_apply_bracket(text[], boolean),
  public.host_set_bracket(text, text, text, text),
  public.host_draw_bracket(),
  public.host_reset_tug(),
  public.get_tug_results(text),
  public.team_game_points(),
  public.get_team_scores(),
  public.get_team_game_scores()
from public, anon, authenticated;
grant execute on function
  public.get_teams(),
  public.choose_team(text),
  public.host_set_teams(jsonb, int),
  public.host_give_bonus(text, int, text),
  public.host_set_winner(text, bigint),
  public.host_set_scoring(int[], int),
  public.tug_join(uuid),
  public.get_tug_bracket(),
  public.host_set_bracket(text, text, text, text),
  public.host_draw_bracket(),
  public.host_reset_tug(),
  public.get_tug_results(text),
  public.get_team_scores(),
  public.get_team_game_scores()
to authenticated;
