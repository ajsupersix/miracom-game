-- 미라콤아이앤씨 People팀 2026 송년회 미니게임
-- Supabase SQL Editor에서 한 번 실행합니다.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 20),
  name_confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.games (
  id text primary key,
  title text not null,
  description text not null default '',
  max_attempts int not null check (max_attempts > 0),
  target_value int not null,              -- 스탑워치: 1/100초 단위 (777 = 7.77초)
  config jsonb not null default '{}'::jsonb,
  is_open boolean not null default false,
  sort_order int not null default 0
);

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  game_id text not null references public.games (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempt_no int not null,
  started_at timestamptz not null default clock_timestamp(),
  stopped_at timestamptz,
  server_elapsed_ms int,
  client_elapsed_ms int,
  result_value int,
  status text not null default 'running'
    check (status in ('running', 'valid', 'rejected', 'abandoned')),
  unique (game_id, user_id, attempt_no)
);

create table public.scores (
  game_id text not null references public.games (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  display_name text not null,
  result_value int not null,
  rank_value int not null,                -- 작을수록 상위
  achieved_at timestamptz not null,
  primary key (game_id, user_id)
);
create index scores_rank_idx on public.scores (game_id, rank_value, achieved_at);

-- 권한: 클라이언트는 조회만 가능. 모든 쓰기는 아래 함수로만 한다.
alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.attempts enable row level security;
alter table public.scores enable row level security;

revoke all on public.profiles, public.games, public.attempts, public.scores from anon, authenticated;
grant select on public.profiles, public.games, public.attempts, public.scores to authenticated;

create policy "own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "read games" on public.games for select to authenticated using (true);
create policy "own attempts" on public.attempts for select to authenticated using (user_id = (select auth.uid()));
create policy "read scores" on public.scores for select to authenticated using (true);

create function public.confirm_display_name(p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if char_length(v_name) not between 2 and 20 then raise exception 'INVALID_NAME'; end if;
  insert into public.profiles (id, display_name) values (v_uid, v_name)
  on conflict (id) do nothing;
  if not found then raise exception 'NAME_ALREADY_CONFIRMED'; end if;
end $$;

-- 시작 버튼을 누른 순간 1회를 차감한다.
create function public.start_attempt(p_game_id text)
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
  select * into v_game from public.games g where g.id = p_game_id;
  if not found then raise exception 'GAME_NOT_FOUND'; end if;
  if not v_game.is_open then raise exception 'GAME_CLOSED'; end if;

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

-- 최고 기록 반영 (내부용). rank_value가 더 작을 때만 갱신하므로 동률이면 먼저 낸 기록이 유지된다.
create function public.record_score(p_attempt public.attempts)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.scores as s (game_id, user_id, display_name, result_value, rank_value, achieved_at)
  select p_attempt.game_id, p_attempt.user_id, p.display_name, p_attempt.result_value,
         abs(p_attempt.result_value - g.target_value), p_attempt.stopped_at
    from public.profiles p, public.games g
   where p.id = p_attempt.user_id and g.id = p_attempt.game_id
  on conflict (game_id, user_id) do update
     set result_value = excluded.result_value,
         rank_value = excluded.rank_value,
         achieved_at = excluded.achieved_at,
         display_name = excluded.display_name
   where excluded.rank_value < s.rank_value
      or (excluded.rank_value = s.rank_value and excluded.achieved_at < s.achieved_at);
$$;

-- 공식 기록은 기기 측정값. 서버 측정 시간과의 차이가 허용 범위를 벗어나면 무효.
create function public.stop_attempt(p_attempt_id uuid, p_client_ms int)
returns table (status text, result_value int, server_elapsed_ms int)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := clock_timestamp();
  v_uid uuid := auth.uid();
  v_a public.attempts;
  v_config jsonb;
  v_server int;
  v_ok boolean;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_client_ms is null or p_client_ms < 0 then raise exception 'INVALID_TIME'; end if;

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

create function public.get_leaderboard(p_game_id text)
returns table (rank bigint, user_id uuid, display_name text, result_value int, rank_value int, achieved_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select row_number() over (order by s.rank_value, s.achieved_at, s.user_id),
         s.user_id, s.display_name, s.result_value, s.rank_value, s.achieved_at
    from public.scores s
   where s.game_id = p_game_id
   order by 1;
$$;

-- 운영자 전용 (SQL Editor): 네트워크 지연으로 무효 처리된 기록 구제
create function public.approve_attempt(p_attempt_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_a public.attempts;
begin
  update public.attempts a set status = 'valid'
   where a.id = p_attempt_id and a.status = 'rejected'
   returning * into v_a;
  if not found then raise exception 'NOT_A_REJECTED_ATTEMPT'; end if;
  perform public.record_score(v_a);
end $$;

revoke execute on function
  public.confirm_display_name(text),
  public.start_attempt(text),
  public.record_score(public.attempts),
  public.stop_attempt(uuid, int),
  public.get_leaderboard(text),
  public.approve_attempt(uuid)
from public, anon, authenticated;
grant execute on function
  public.confirm_display_name(text),
  public.start_attempt(text),
  public.stop_attempt(uuid, int),
  public.get_leaderboard(text)
to authenticated;

alter publication supabase_realtime add table public.scores;

insert into public.games (id, title, description, max_attempts, target_value, config, is_open, sort_order)
values (
  'stopwatch-777',
  '7.77 스탑워치',
  '감각만으로 정확히 7.77초에 멈춰 보세요. 5초가 지나면 숫자가 가려집니다.',
  3, 777,
  '{"blind_after_ms": 5000, "max_lag_ms": 800, "early_slack_ms": 100, "max_duration_ms": 60000}',
  true, 1
);
