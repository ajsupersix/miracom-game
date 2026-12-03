-- 0018: 접속 하트비트, 줄다리기 경기 단위 진행
--
-- 1) 접속 현황을 Realtime Presence 대신 하트비트로 센다.
--    참가자 화면이 15초마다 touch_seen()을 부르고, 마지막 접속이 30초 안이면 "접속 중"이다.
--    판정은 서버 시각으로 하므로 휴대폰 시계가 틀려도 상관없다.
-- 2) 줄다리기 토너먼트를 경기 단위로 진행한다.
--    경기 상태: pending(대기) → ready(준비) → running(진행 중) → done(종료)
--    사회자: [다음 경기 준비] host_tug_prepare → [경기 시작] host_action('start') → 자동 판정
--            [이 경기 다시 하기] host_tug_redo(slot): 그 경기 기록만 지운다.
--    동점: 판정 방식(합계/평균)으로 같으면, 합계 방식일 때는 1인당 평균으로 한 번 더 비교한다.
--          그래도 같으면 경기를 ready로 되돌리고 rematch(재경기 필요)를 표시한다.

-- ── 1. 접속 하트비트 ─────────────────────────────────────

-- 15초마다 부른다. 화면 복귀 등으로 몰려 부를 때만 막도록 5초 안의 반복은 건너뛴다.
create or replace function public.touch_seen()
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles p
     set last_seen_at = now()
   where p.id = auth.uid()
     and (p.last_seen_at is null or p.last_seen_at < now() - interval '5 seconds');
$$;

-- online: 마지막 접속이 30초 안 (서버 시각 기준)
drop function public.admin_users();
create function public.admin_users()
returns table (user_id uuid, display_name text, email text, team text, method text, is_admin boolean,
               last_seen_at timestamptz, online boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
    select u.id, p.display_name, u.email::text, public.team_of(u.id),
           case when public.team_of(u.id) is null then null
                else coalesce((select m.source from public.team_members m where m.user_id = u.id), 'email') end,
           public.is_admin_user(u.id),
           p.last_seen_at,
           coalesce(p.last_seen_at > now() - interval '30 seconds', false)
      from auth.users u
      left join public.profiles p on p.id = u.id
     order by p.display_name nulls last, u.email;
end $$;

revoke execute on function public.touch_seen(), public.admin_users() from public, anon;
grant execute on function public.touch_seen(), public.admin_users() to authenticated;

-- ── 2. 줄다리기 경기 단위 진행 ───────────────────────────

alter table public.tug_matches drop constraint tug_matches_status_check;
alter table public.tug_matches add constraint tug_matches_status_check
  check (status in ('pending', 'ready', 'running', 'done'));
alter table public.tug_matches add column rematch boolean not null default false;

-- 줄다리기 스테이지 id (없으면 null)
create function public.tug_stage_id()
returns text
language sql stable security definer set search_path = ''
as $$
  select s.id from public.stages s join public.games g on g.id = s.game_id
   where g.config ->> 'engine' = 'tug' order by s.sort_order limit 1;
$$;

-- 판정 (내부용). 호출 전에 event_state를 잠가야 한다.
create or replace function public.tug_decide(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.tug_rounds;
  v_t jsonb;
  v_ta bigint;
  v_tb bigint;
  v_pa int;
  v_pb int;
  v_a numeric;
  v_b numeric;
  v_winner text;
  v_loser text;
begin
  select * into v_round from public.tug_rounds r where r.id = p_round_id for update;
  if v_round.status <> 'running' then return; end if;
  v_t := public.tug_totals(p_round_id);
  v_ta := (v_t ->> 'a_taps')::bigint;
  v_tb := (v_t ->> 'b_taps')::bigint;
  v_pa := (v_t ->> 'a_players')::int;
  v_pb := (v_t ->> 'b_players')::int;

  -- 평균은 a/인원A 와 b/인원B 를 정수로 비교한다. 인원이 없는 팀은 0.
  if v_round.win_metric = 'average' then
    v_a := v_ta * greatest(v_pb, 1);
    v_b := v_tb * greatest(v_pa, 1);
  else
    v_a := v_ta;
    v_b := v_tb;
    if v_a = v_b then  -- 합계가 같으면 1인당 평균으로 비교
      v_a := case when v_pa = 0 then 0 else v_ta * greatest(v_pb, 1) end;
      v_b := case when v_pb = 0 then 0 else v_tb * greatest(v_pa, 1) end;
    end if;
  end if;
  v_winner := case when v_a > v_b then v_t ->> 'team_a' when v_b > v_a then v_t ->> 'team_b' end;
  v_loser := case when v_winner is null then null
                  when v_winner = v_t ->> 'team_a' then v_t ->> 'team_b' else v_t ->> 'team_a' end;

  update public.tug_rounds r set status = 'done', winner_team = v_winner where r.id = p_round_id;

  insert into public.stage_runs (stage_id, ended_at) values (v_round.stage_id, clock_timestamp())
  on conflict (stage_id) do update set ended_at = excluded.ended_at;

  if v_round.match_slot is null then return; end if;

  if v_winner is null then
    -- 재경기 필요: 같은 경기를 다시 시작할 수 있게 준비 상태로 둔다.
    update public.tug_matches m set status = 'ready', rematch = true where m.slot = v_round.match_slot;
    return;
  end if;

  update public.tug_matches m
     set status = 'done', winner_team = v_winner, loser_team = v_loser, rematch = false
   where m.slot = v_round.match_slot;
  if v_round.match_slot = 'sf1' then
    update public.tug_matches m set team_a = v_winner where m.slot = 'final';
    update public.tug_matches m set team_a = v_loser where m.slot = 'third';
  elsif v_round.match_slot = 'sf2' then
    update public.tug_matches m set team_b = v_winner where m.slot = 'final';
    update public.tug_matches m set team_b = v_loser where m.slot = 'third';
  end if;

  -- 4경기가 모두 끝나면 최종 순위를 확정(공개)하고 점수에 반영한다.
  if not exists (select 1 from public.tug_matches m where m.stage_id = v_round.stage_id and m.status <> 'done') then
    update public.stage_runs r
       set revealed_at = clock_timestamp(),
           winner_team = (select m.winner_team from public.tug_matches m where m.slot = 'final')
     where r.stage_id = v_round.stage_id;
  end if;
end $$;

-- [다음 경기 준비]: 아직 하지 않은 경기 중 두 팀이 정해진 첫 경기를 준비 상태로 둔다.
create function public.host_tug_prepare()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_stage text := public.tug_stage_id();
  v_match public.tug_matches;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if v_stage is null then raise exception 'NO_TUG_STAGE'; end if;
  perform 1 from public.event_state e for update;
  if not exists (select 1 from public.event_state e where e.stage_id = v_stage) then raise exception 'NOT_TUG_STAGE'; end if;
  if exists (select 1 from public.event_state e where e.phase = 'live') then raise exception 'STAGE_LIVE'; end if;
  if not exists (select 1 from public.tug_matches m) then raise exception 'BRACKET_REQUIRED'; end if;
  if exists (select 1 from public.tug_matches m where m.status in ('ready', 'running')) then
    raise exception 'MATCH_NOT_DONE';
  end if;

  select * into v_match from public.tug_matches m
   where m.status = 'pending' and m.team_a is not null and m.team_b is not null
   order by m.ord limit 1;
  if not found then
    if not exists (select 1 from public.tug_matches m where m.status <> 'done') then raise exception 'TOURNAMENT_DONE'; end if;
    raise exception 'WAITING_SEMIFINAL';
  end if;

  update public.tug_matches m set status = 'ready', rematch = false where m.slot = v_match.slot;
  update public.event_state e set phase = 'ready', version = e.version + 1, updated_at = clock_timestamp() where e.id;
end $$;

-- [경기 시작]: 준비된 경기를 시작한다. (host_action('start')가 부른다)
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

  if not exists (select 1 from public.tug_matches m where m.stage_id = p_stage_id) then
    raise exception 'BRACKET_REQUIRED';
  end if;
  select * into v_match from public.tug_matches m where m.stage_id = p_stage_id and m.status = 'ready';
  if not found then
    if not exists (select 1 from public.tug_matches m where m.stage_id = p_stage_id and m.status <> 'done') then
      raise exception 'TOURNAMENT_DONE';
    end if;
    raise exception 'MATCH_NOT_READY';
  end if;

  update public.tug_rounds r set status = 'cancelled' where r.stage_id = p_stage_id and r.status = 'running';
  update public.tug_matches m set status = 'running', rematch = false where m.slot = v_match.slot;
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

-- [경기 중단]: 마감 전이면 지금 경기만 무효로 하고 준비 상태로 되돌린다. (다시 시작하면 같은 경기)
--             마감 후인데 집계가 안 됐으면 집계한다. 릴레이 처리는 0014와 같다.
create or replace function public.on_stage_end(p_stage_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.tug_rounds;
begin
  update public.rr_rounds r set status = 'cancelled', version = r.version + 1
   where r.stage_id = p_stage_id and r.status in ('ready', 'running');

  select * into v_round from public.tug_rounds r
   where r.stage_id = p_stage_id and r.status = 'running';
  if not found then return; end if;
  if clock_timestamp() > v_round.ends_at + interval '3 seconds' then
    perform public.tug_decide(v_round.id);
  else
    update public.tug_rounds r set status = 'cancelled' where r.id = v_round.id;
    update public.tug_matches m set status = 'ready' where m.slot = v_round.match_slot and m.status = 'running';
  end if;
end $$;

-- [이 경기 다시 하기]: 그 경기의 기록만 지우고 준비 상태로 되돌린다. 다른 경기 기록은 그대로다.
-- 준결승을 다시 하려면 그 결과로 정해진 3·4위전·결승이 아직 시작 전이어야 한다.
create function public.host_tug_redo(p_slot text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_stage text := public.tug_stage_id();
  v_match public.tug_matches;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  perform 1 from public.event_state e for update;
  if exists (select 1 from public.event_state e where e.phase = 'live') then raise exception 'STAGE_LIVE'; end if;
  select * into v_match from public.tug_matches m where m.slot = p_slot for update;
  if not found then raise exception 'NO_MATCH'; end if;
  if v_match.status = 'pending' then raise exception 'MATCH_NOT_STARTED'; end if;

  if p_slot in ('sf1', 'sf2') and v_match.status = 'done' then
    if exists (select 1 from public.tug_matches m where m.slot in ('third', 'final') and m.status in ('running', 'done')) then
      raise exception 'LATER_MATCH_PLAYED';
    end if;
    -- 이 준결승 결과로 채운 자리를 비운다.
    if p_slot = 'sf1' then
      update public.tug_matches m set team_a = null, status = 'pending', rematch = false where m.slot in ('third', 'final');
    else
      update public.tug_matches m set team_b = null, status = 'pending', rematch = false where m.slot in ('third', 'final');
    end if;
  end if;

  -- 준비된 다른 경기가 있으면 대기로 되돌린다. (준비 상태는 한 경기만)
  update public.tug_matches m set status = 'pending' where m.slot <> p_slot and m.status = 'ready';
  delete from public.tug_rounds r where r.match_slot = p_slot;
  update public.tug_matches m
     set status = 'ready', winner_team = null, loser_team = null, rematch = false
   where m.slot = p_slot;
  -- 최종 순위가 확정됐다면 취소한다. (점수도 함께 빠진다)
  update public.stage_runs r set revealed_at = null, winner_team = null where r.stage_id = v_stage;
  update public.event_state e set phase = 'ready', version = e.version + 1, updated_at = clock_timestamp() where e.id;
end $$;

-- 대진표에 재경기 필요 표시를 더한다.
create or replace function public.get_tug_bracket()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'draw_no', coalesce(max(m.draw_no), 0),
    'via_draw', coalesce(bool_or(m.via_draw), false),
    'matches', coalesce(jsonb_agg(jsonb_build_object(
        'slot', m.slot, 'ord', m.ord, 'team_a', m.team_a, 'team_b', m.team_b, 'status', m.status,
        'winner_team', m.winner_team, 'loser_team', m.loser_team, 'rematch', m.rematch) order by m.ord), '[]'::jsonb),
    'placements', coalesce((select jsonb_agg(jsonb_build_object('place', p.place, 'team', p.team) order by p.place)
                              from public.tug_placements() p), '[]'::jsonb))
  from public.tug_matches m;
$$;

revoke execute on function
  public.tug_stage_id(), public.tug_decide(uuid), public.on_stage_start(text), public.on_stage_end(text),
  public.host_tug_prepare(), public.host_tug_redo(text), public.get_tug_bracket()
from public, anon, authenticated;
grant execute on function public.host_tug_prepare(), public.host_tug_redo(text), public.get_tug_bracket() to authenticated;
