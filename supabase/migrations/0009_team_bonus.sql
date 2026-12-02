-- 응원(보너스) 점수. 0008_leaderboards.sql 다음에 SQL Editor에서 한 번 실행합니다.
-- 게임 점수와 섞지 않고 별도 테이블에 기록하며, 팀 종합 점수 = 게임 점수 + 응원 점수 입니다.

create table public.team_bonus (
  id uuid primary key default gen_random_uuid(),
  team text not null check (team in ('A', 'B')),
  points int not null check (points between -100 and 100 and points <> 0),
  reason text not null default '' check (char_length(reason) <= 30),
  created_at timestamptz not null default clock_timestamp(),
  cancelled_at timestamptz                    -- 취소하면 시각이 들어간다. 내역은 남기고 점수에서만 뺀다.
);
create index team_bonus_created_idx on public.team_bonus (created_at);

alter table public.team_bonus enable row level security;
revoke all on public.team_bonus from anon, authenticated;
grant select on public.team_bonus to authenticated;
create policy "read team bonus" on public.team_bonus for select to authenticated using (true);
alter publication supabase_realtime add table public.team_bonus;

-- ── 지급·취소 (사회자) ───────────────────────────────────

create function public.host_give_bonus(p_team text, p_points int, p_reason text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_reason text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_team is null or p_team not in ('A', 'B') then raise exception 'INVALID_TEAM'; end if;
  if p_points is null or p_points = 0 or p_points not between -100 and 100 then raise exception 'INVALID_POINTS'; end if;
  if char_length(v_reason) > 30 then raise exception 'INVALID_REASON'; end if;
  insert into public.team_bonus (team, points, reason) values (p_team, p_points, v_reason) returning id into v_id;
  return v_id;
end $$;

-- 이미 취소한 항목을 다시 취소해도 오류 없이 지나간다.
create function public.host_cancel_bonus(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.team_bonus b set cancelled_at = clock_timestamp() where b.id = p_id and b.cancelled_at is null;
  if not found and not exists (select 1 from public.team_bonus b where b.id = p_id) then
    raise exception 'NO_BONUS';
  end if;
end $$;

-- ── 팀 종합 점수에 응원 점수 합산 ────────────────────────

-- 공개한 스테이지만 합산한다. 개인전: 팀 배정자 순위로 1위 20점 … 20위 1점. 팀전: 승리 팀 30점. 응원 점수: 취소하지 않은 합계.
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
    union all
    select b.team, b.points from public.team_bonus b where b.cancelled_at is null
  )
  select x.team, coalesce(sum(earned.points), 0)::int
    from (values ('A'), ('B')) x (team)
    left join earned on earned.team = x.team
   group by x.team
   order by x.team;
$$;

-- ── 전체 초기화에 응원 점수 포함 ─────────────────────────

create or replace function public.on_event_reset()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.tug_rounds where true;
  delete from public.team_bonus where true;
end $$;

revoke execute on function public.host_give_bonus(text, int, text), public.host_cancel_bonus(uuid)
  from public, anon, authenticated;
grant execute on function public.host_give_bonus(text, int, text), public.host_cancel_bonus(uuid) to authenticated;
