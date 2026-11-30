-- 관리자 초기화 기능. 0001_init.sql 다음에 SQL Editor에서 한 번 실행합니다.

-- 관리자 목록. 클라이언트 권한이 없으며 SQL Editor에서만 추가한다.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

-- 참가자별 도전 현황
create function public.admin_participants(p_game_id text)
returns table (user_id uuid, display_name text, attempts_used int, exhausted boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
    select a.user_id, p.display_name, count(*)::int, count(*) >= g.max_attempts
      from public.attempts a
      join public.profiles p on p.id = a.user_id
      join public.games g on g.id = a.game_id
     where a.game_id = p_game_id
     group by a.user_id, p.display_name, g.max_attempts
     order by p.display_name, a.user_id;
end $$;

-- 도전 횟수와 순위 기록을 삭제하고, 초기화한 인원을 돌려준다.
-- p_scope: 'all' = 전체, 'exhausted' = 도전 횟수를 모두 쓴 사람 (마지막 도전이 진행 중이면 제외)
create function public.admin_reset(p_game_id text, p_scope text)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_game public.games;
  v_users uuid[];
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_scope is null or p_scope not in ('all', 'exhausted') then raise exception 'INVALID_SCOPE'; end if;
  select * into v_game from public.games g where g.id = p_game_id;
  if not found then raise exception 'GAME_NOT_FOUND'; end if;

  if p_scope = 'all' then
    select coalesce(array_agg(u.user_id), '{}') into v_users from (
      select a.user_id from public.attempts a where a.game_id = p_game_id
      union
      select s.user_id from public.scores s where s.game_id = p_game_id
    ) u;
  else
    select coalesce(array_agg(u.user_id), '{}') into v_users from (
      select a.user_id from public.attempts a
       where a.game_id = p_game_id
       group by a.user_id
      having count(*) >= v_game.max_attempts
         and not bool_or(
               a.status = 'running'
               and a.started_at > clock_timestamp()
                   - make_interval(secs => coalesce((v_game.config ->> 'max_duration_ms')::int, 60000) / 1000.0)
             )
    ) u;
  end if;

  -- 도전을 먼저 지운다. 정지 처리 중인 건이 있으면 끝난 뒤에 지워지고, 그 기록도 아래에서 삭제된다.
  delete from public.attempts a where a.game_id = p_game_id and a.user_id = any (v_users);
  delete from public.scores s where s.game_id = p_game_id and s.user_id = any (v_users);
  return cardinality(v_users);
end $$;

revoke execute on function
  public.is_admin(),
  public.admin_participants(text),
  public.admin_reset(text, text)
from public, anon, authenticated;
grant execute on function
  public.is_admin(),
  public.admin_participants(text),
  public.admin_reset(text, text)
to authenticated;
