-- 0019: 줄다리기 경기가 끝나면 서버가 바로 판정한다.
--
-- 지금까지는 화면이 마감 3초 뒤 tug_finalize를 불러야 판정이 났다. 호출이 실패하거나 늦으면
-- 판이 running으로 남아 모든 화면이 "집계 중…"에 머물고, 사회자는 다음 경기를 준비할 수 없었다.
-- 이제 모든 화면이 1~4초마다 부르는 tug_state가 마감 1초 뒤의 판을 그 자리에서 판정한다.
-- 여러 화면이 동시에 불러도 tug_decide가 판을 잠근 뒤 running이 아니면 끝내므로 한 번만 판정된다.
-- 판정 여유는 3초에서 1초로 줄인다. (휴대폰은 0.4초마다 탭을 보낸다)

-- 판정 + 행사 상태를 ended로. 호출 전에 event_state를 잠가야 한다. (내부용)
create or replace function public.tug_close(p_round_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_stage text;
begin
  select r.stage_id into v_stage from public.tug_rounds r where r.id = p_round_id;
  perform public.tug_decide(p_round_id);
  update public.event_state e
     set phase = 'ended', version = e.version + 1, updated_at = clock_timestamp()
   where e.id and e.stage_id = v_stage and e.phase = 'live';
end $$;

create or replace function public.tug_state()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  select r.id into v_id
    from public.tug_rounds r
    join public.event_state e on e.stage_id = r.stage_id
   where r.status = 'running' and clock_timestamp() > r.ends_at + interval '1 second'
   order by r.starts_at desc
   limit 1;
  if v_id is not null then
    perform 1 from public.event_state e for update;
    perform public.tug_close(v_id);
  end if;

  return (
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
     limit 1);
end $$;

create or replace function public.tug_finalize(p_round_id uuid)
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
  if clock_timestamp() <= v_round.ends_at + interval '1 second' then raise exception 'TOO_EARLY'; end if;
  perform public.tug_close(p_round_id);
end $$;

-- [경기 중단]: 0018과 같고 여유 시간만 1초로 줄였다.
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
  if clock_timestamp() > v_round.ends_at + interval '1 second' then
    perform public.tug_decide(v_round.id);
  else
    update public.tug_rounds r set status = 'cancelled' where r.id = v_round.id;
    update public.tug_matches m set status = 'ready' where m.slot = v_round.match_slot and m.status = 'running';
  end if;
end $$;

revoke execute on function public.tug_close(uuid), public.on_stage_end(text) from public, anon, authenticated;
revoke execute on function public.tug_state(), public.tug_finalize(uuid) from public, anon;
grant execute on function public.tug_state(), public.tug_finalize(uuid) to authenticated;
