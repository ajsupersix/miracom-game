-- 모든 게임을 보여 주는 리더보드. 0007_event_info.sql 다음에 SQL Editor에서 한 번 실행합니다.
--
-- - games.rank_by: 게임의 순위 기준 (개인전/팀전은 기존 games.mode)
-- - get_game_ranking: 게임 설정에 따라 정렬한 개인 순위 + 팀 (스탑워치 기록, 줄다리기 탭 수)
-- - get_tug_results: 줄다리기 판별 결과와 공개된 승리 팀
-- - get_team_game_scores: 공개된 게임의 팀별 획득 점수 (팀 종합 표)

-- ── 순위 기준 설정 ───────────────────────────────────────

alter table public.games
  add column rank_by text not null default 'closest_to_target'
    check (rank_by in ('closest_to_target', 'most_taps', 'shortest_time'));
-- closest_to_target: 목표와의 차이가 작은 순 / most_taps: 탭 수가 많은 순 / shortest_time: 기록이 짧은 순

update public.games set rank_by = 'most_taps' where id = 'tug-of-war';

-- ── 개인 순위 ────────────────────────────────────────────

-- 줄다리기는 판(진행 중·완료)의 탭 수를 사람별로 합산하고, 그 밖의 개인전은 scores를 기준에 맞게 정렬한다.
create function public.get_game_ranking(p_game_id text)
returns table (rank bigint, user_id uuid, display_name text, team text, result_value int, rank_value int)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_game public.games;
begin
  select * into v_game from public.games g where g.id = p_game_id;
  if not found then return; end if;

  if v_game.config ->> 'engine' = 'tug' then
    return query
      select row_number() over (order by t.taps desc, t.user_id),
             t.user_id, t.display_name, t.team, t.taps::int, (-t.taps)::int
        from (
          select p.user_id, pr.display_name,
                 (array_agg(p.team order by r.starts_at desc))[1] as team,
                 sum(p.taps) as taps
            from public.tug_players p
            join public.tug_rounds r on r.id = p.round_id and r.status in ('running', 'done')
            join public.stages s on s.id = r.stage_id and s.game_id = p_game_id
            join public.profiles pr on pr.id = p.user_id
           group by p.user_id, pr.display_name
          having sum(p.taps) > 0
        ) t
       order by 1;
    return;
  end if;

  return query
    select row_number() over (
             order by case v_game.rank_by
                        when 'most_taps' then -s.result_value
                        when 'shortest_time' then s.result_value
                        else s.rank_value end,
                      s.achieved_at, s.user_id),
           s.user_id, s.display_name, s.team, s.result_value, s.rank_value
      from public.scores s
     where s.game_id = p_game_id
     order by 1;
end $$;

-- ── 줄다리기 결과 ────────────────────────────────────────

-- winner_team은 공개한 뒤에만 돌려준다. rounds는 판 순서대로이며, 무승부로 다시 한 판은 모두 남는다.
create function public.get_tug_results(p_game_id text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'winner_team',
      (select r.winner_team from public.stage_runs r join public.stages s on s.id = r.stage_id
        where s.game_id = p_game_id and r.revealed_at is not null),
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

-- 다시 시작해도 무승부였던 판은 기록으로 남긴다. (이미 승부가 난 판과 진행 중이던 판만 무효 처리)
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

  update public.tug_rounds r set status = 'cancelled'
   where r.stage_id = p_stage_id and (r.status = 'running' or r.winner_team is not null);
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

-- ── 팀 종합: 게임별 획득 점수 ────────────────────────────

-- get_team_scores와 같은 규칙(개인전 1위 20점 … 20위 1점, 팀전 승리 팀 30점)이며 공개한 게임만 돌려준다.
create function public.get_team_game_scores()
returns table (game_id text, team text, points int)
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
    select v.game_id, sc.team,
           row_number() over (partition by sc.game_id order by sc.rank_value, sc.achieved_at, sc.user_id) as place
      from public.scores sc
      join revealed v on v.game_id = sc.game_id and v.mode = 'individual'
     where sc.team is not null
  ),
  earned as (
    select ranked.game_id, ranked.team, greatest(21 - ranked.place, 0)::int as points from ranked
    union all
    select v.game_id, v.winner_team, 30 from revealed v where v.mode = 'team' and v.winner_team is not null
  )
  select v.game_id, x.team, coalesce(sum(e.points), 0)::int
    from revealed v
    cross join (values ('A'), ('B')) x (team)
    left join earned e on e.game_id = v.game_id and e.team = x.team
   group by v.game_id, x.team
   order by v.game_id, x.team;
$$;

revoke execute on function
  public.get_game_ranking(text),
  public.get_tug_results(text),
  public.get_team_game_scores()
from public, anon, authenticated;
grant execute on function
  public.get_game_ranking(text),
  public.get_tug_results(text),
  public.get_team_game_scores()
to authenticated;
