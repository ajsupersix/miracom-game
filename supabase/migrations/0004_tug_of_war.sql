-- 팀 줄다리기. 0003_event_teams.sql 다음에 SQL Editor에서 한 번 실행합니다.

update public.games
   set description = '15초 동안 버튼을 연타해 줄을 당기세요.',
       config = '{"engine": "tug", "duration_s": 15, "countdown_s": 3, "max_taps_per_sec": 15, "win_metric": "average"}'
 where id = 'tug-of-war';

-- 한 판. 설정은 시작 시점의 값을 복사해 둔다.
create table public.tug_rounds (
  id uuid primary key default gen_random_uuid(),
  stage_id text not null references public.stages (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  duration_s int not null check (duration_s between 1 and 120),
  max_taps_per_sec int not null check (max_taps_per_sec > 0),
  win_metric text not null check (win_metric in ('average', 'total')),
  status text not null default 'running' check (status in ('running', 'done', 'cancelled')),
  winner_team text check (winner_team in ('A', 'B'))
);

create table public.tug_players (
  round_id uuid not null references public.tug_rounds (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  team text not null check (team in ('A', 'B')),
  buckets int[] not null,                 -- 초 단위 탭 수
  taps int not null default 0,
  primary key (round_id, user_id)
);

-- 합계 방송 빈도 제한용
create table public.tug_pulse (
  round_id uuid primary key references public.tug_rounds (id) on delete cascade,
  sent_at timestamptz not null default '-infinity'
);

alter table public.tug_rounds enable row level security;
alter table public.tug_players enable row level security;
alter table public.tug_pulse enable row level security;
revoke all on public.tug_rounds, public.tug_players, public.tug_pulse from anon, authenticated;

-- 합계는 DB만 보낼 수 있다. (INSERT 정책이 없으므로 참가자는 방송할 수 없다.)
create policy "receive tug totals" on realtime.messages for select to authenticated
using ((select realtime.topic()) = 'tug' and realtime.messages.extension = 'broadcast');

create function public.server_now()
returns timestamptz
language sql volatile security invoker set search_path = ''
as $$ select clock_timestamp(); $$;

create function public.tug_totals(p_round_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'round_id', p_round_id,
    'a_taps', coalesce(sum(p.taps) filter (where p.team = 'A'), 0),
    'a_players', count(*) filter (where p.team = 'A'),
    'b_taps', coalesce(sum(p.taps) filter (where p.team = 'B'), 0),
    'b_players', count(*) filter (where p.team = 'B'))
  from public.tug_players p
  where p.round_id = p_round_id;
$$;

-- 초당 최대 4번만 보낸다. 방송에 실패해도 기록 저장은 유지한다.
create function public.tug_broadcast(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.tug_pulse u
   where u.round_id = p_round_id and u.sent_at <= clock_timestamp() - interval '250 milliseconds'
   for update skip locked;
  if not found then return; end if;
  update public.tug_pulse u set sent_at = clock_timestamp() where u.round_id = p_round_id;
  begin
    perform realtime.send(
      payload => public.tug_totals(p_round_id), event => 'totals', topic => 'tug', private => true);
  exception when others then
    raise warning 'tug broadcast failed: %', sqlerrm;
  end;
end $$;

-- 현재 스테이지의 가장 최근 판과 합계, 내 기록
create function public.tug_state()
returns jsonb
language sql volatile security definer set search_path = ''
as $$
  select public.tug_totals(r.id) || jsonb_build_object(
           'starts_at', r.starts_at, 'ends_at', r.ends_at, 'duration_s', r.duration_s,
           'max_taps_per_sec', r.max_taps_per_sec, 'win_metric', r.win_metric,
           'status', r.status, 'winner_team', r.winner_team,
           'my_buckets', (select to_jsonb(p.buckets) from public.tug_players p
                           where p.round_id = r.id and p.user_id = auth.uid()))
    from public.tug_rounds r
    join public.event_state e on e.stage_id = r.stage_id
   where r.status <> 'cancelled'
   order by r.starts_at desc
   limit 1;
$$;

-- 게임 화면을 열면 참여 인원에 포함된다. (한 번도 누르지 않아도 평균의 분모가 된다.)
create function public.tug_join(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_team text := public.team_of(auth.uid());
  v_round public.tug_rounds;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid) then raise exception 'NAME_REQUIRED'; end if;
  if v_team is null then raise exception 'TEAM_REQUIRED'; end if;
  select * into v_round from public.tug_rounds r where r.id = p_round_id for share;
  if not found or v_round.status <> 'running' or clock_timestamp() >= v_round.ends_at then
    raise exception 'ROUND_CLOSED';
  end if;
  insert into public.tug_players (round_id, user_id, team, buckets)
  values (p_round_id, v_uid, v_team, array_fill(0, array[v_round.duration_s]))
  on conflict (round_id, user_id) do nothing;
  perform public.tug_broadcast(p_round_id);
end $$;

-- p_buckets: 시작부터 1초 단위의 "누적" 탭 수 배열. 같은 값을 다시 보내도 두 번 세지 않는다.
-- 한 칸은 초당 최대치까지만 인정하고, 아직 오지 않은 시간의 칸은 무시한다.
create function public.tug_submit(p_round_id uuid, p_buckets int[])
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz;
  v_round public.tug_rounds;
  v_buckets int[];
  v_taps int;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into v_round from public.tug_rounds r where r.id = p_round_id for share;
  v_now := clock_timestamp();
  -- 종료 후 3초까지는 마지막 전송을 받는다.
  if v_round.id is null or v_round.status <> 'running' or v_now > v_round.ends_at + interval '3 seconds' then
    raise exception 'ROUND_CLOSED';
  end if;
  select p.buckets into v_buckets from public.tug_players p
   where p.round_id = p_round_id and p.user_id = v_uid for update;
  if not found then raise exception 'NOT_JOINED'; end if;

  for i in 1 .. v_round.duration_s loop
    -- 기기 시각 오차 0.5초 허용
    if v_now >= v_round.starts_at + make_interval(secs => i - 1.5) then
      v_buckets[i] := greatest(v_buckets[i], least(coalesce(p_buckets[i], 0), v_round.max_taps_per_sec));
    end if;
  end loop;
  select sum(x)::int into v_taps from unnest(v_buckets) x;

  update public.tug_players p set buckets = v_buckets, taps = v_taps
   where p.round_id = p_round_id and p.user_id = v_uid;
  perform public.tug_broadcast(p_round_id);
  return v_taps;
end $$;

-- 판정 (내부용). 호출 전에 event_state를 잠가야 한다.
create function public.tug_decide(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.tug_rounds;
  v_t jsonb;
  v_a bigint;
  v_b bigint;
  v_winner text;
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
  v_winner := case when v_a > v_b then 'A' when v_b > v_a then 'B' end;

  update public.tug_rounds r set status = 'done', winner_team = v_winner where r.id = p_round_id;
  -- 승부가 나면 바로 공개한다. 동점이면 공개하지 않고 사회자가 다시 시작한다.
  insert into public.stage_runs (stage_id, ended_at, revealed_at, winner_team)
  values (v_round.stage_id, clock_timestamp(),
          case when v_winner is not null then clock_timestamp() end, v_winner)
  on conflict (stage_id) do update
     set revealed_at = excluded.revealed_at, winner_team = excluded.winner_team;
end $$;

-- 마감 시간이 지난 판을 집계한다. 시간은 서버가 확인하며 여러 번 호출해도 결과는 같다.
create function public.tug_finalize(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.tug_rounds;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  perform 1 from public.event_state e for update;
  select * into v_round from public.tug_rounds r where r.id = p_round_id;
  if v_round.id is null then raise exception 'ROUND_CLOSED'; end if;
  if v_round.status <> 'running' then return; end if;
  if clock_timestamp() <= v_round.ends_at + interval '3 seconds' then raise exception 'TOO_EARLY'; end if;

  perform public.tug_decide(p_round_id);
  update public.event_state e
     set phase = 'ended', version = e.version + 1, updated_at = clock_timestamp()
   where e.id and e.stage_id = v_round.stage_id and e.phase = 'live';
end $$;

create or replace function public.on_stage_start(p_stage_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_config jsonb;
  v_start timestamptz;
  v_duration int;
  v_id uuid;
begin
  select g.config into v_config from public.stages s join public.games g on g.id = s.game_id
   where s.id = p_stage_id;
  if v_config ->> 'engine' is distinct from 'tug' then return; end if;

  update public.tug_rounds r set status = 'cancelled' where r.stage_id = p_stage_id;
  v_duration := coalesce((v_config ->> 'duration_s')::int, 15);
  -- 전달 여유 1초 + 카운트다운
  v_start := clock_timestamp()
             + make_interval(secs => 1 + coalesce((v_config ->> 'countdown_s')::int, 3));
  insert into public.tug_rounds (stage_id, starts_at, ends_at, duration_s, max_taps_per_sec, win_metric)
  values (p_stage_id, v_start, v_start + make_interval(secs => v_duration), v_duration,
          coalesce((v_config ->> 'max_taps_per_sec')::int, 15),
          coalesce(v_config ->> 'win_metric', 'average'))
  returning id into v_id;
  insert into public.tug_pulse (round_id) values (v_id);
end $$;

-- 사회자가 종료: 마감 전이면 그 판은 무효, 마감 후인데 집계가 안 됐으면 집계한다.
create or replace function public.on_stage_end(p_stage_id text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_round public.tug_rounds;
begin
  select * into v_round from public.tug_rounds r
   where r.stage_id = p_stage_id and r.status = 'running';
  if not found then return; end if;
  if clock_timestamp() > v_round.ends_at + interval '3 seconds' then
    perform public.tug_decide(v_round.id);
  else
    update public.tug_rounds r set status = 'cancelled' where r.id = v_round.id;
  end if;
end $$;

create or replace function public.on_event_reset()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.tug_rounds where true;
end $$;

-- 판정 방식 변경. 다음에 시작하는 판부터 적용된다.
create function public.host_set_tug_metric(p_metric text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_metric is null or p_metric not in ('average', 'total') then raise exception 'INVALID_METRIC'; end if;
  update public.games g set config = jsonb_set(g.config, '{win_metric}', to_jsonb(p_metric))
   where g.config ->> 'engine' = 'tug';
end $$;

revoke execute on function
  public.server_now(),
  public.tug_totals(uuid),
  public.tug_broadcast(uuid),
  public.tug_state(),
  public.tug_join(uuid),
  public.tug_submit(uuid, int[]),
  public.tug_decide(uuid),
  public.tug_finalize(uuid),
  public.host_set_tug_metric(text)
from public, anon, authenticated;
grant execute on function
  public.server_now(),
  public.tug_state(),
  public.tug_join(uuid),
  public.tug_submit(uuid, int[]),
  public.tug_finalize(uuid),
  public.host_set_tug_metric(text)
to authenticated;
