-- 2026-12-03 수정. SQL Editor에서 한 번 실행합니다. (0016 다음)
-- 1) 릴레이 설정 저장: UPDATE에 WHERE가 없어 Supabase API(pg_safeupdate)에서 21000 오류로 막혔다.
-- 2) 릴레이 출전자 배정: 접속 목록(p_online)이 null이면 접속 확인 없이 팀원 전체에서 뽑는다. (호스트가 경고를 보고 진행)
-- 3) 마지막 접속 시각: profiles.last_seen_at과 본인만 갱신하는 touch_seen(). 호스트 참가자 목록에 쓴다.

create or replace function public.host_rr_set_settings(
  p_draw int, p_answer int, p_rounds int, p_points int, p_difficulty text[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_draw not between 3 and 60 or p_answer not between 3 and 60 or p_rounds not between 1 and 10
     or p_points not between 0 and 1000
     or coalesce(array_length(p_difficulty, 1), 0) = 0
     or exists (select 1 from unnest(p_difficulty) d where d not in ('easy', 'normal')) then
    raise exception 'INVALID_SETTINGS';
  end if;
  update public.rr_settings s
     set draw_seconds = p_draw, answer_seconds = p_answer, rounds_per_team = p_rounds,
         points = p_points, round_difficulty = p_difficulty
   where s.id;
end $$;

create or replace function public.rr_assign(p_round_id uuid, p_team text, p_online uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_guesser uuid;
begin
  select coalesce(array_agg(x.id order by random()), '{}') into v_ids
    from (select p.id from public.profiles p
           where (p_online is null or p.id = any (p_online)) and public.team_of(p.id) = p_team) x;
  if coalesce(array_length(v_ids, 1), 0) < 2 then raise exception 'NOT_ENOUGH_PLAYERS'; end if;
  v_guesser := v_ids[1];
  update public.rr_rounds r
     set guesser_id = v_guesser, announce_at = clock_timestamp() + interval '5 seconds', version = r.version + 1
   where r.id = p_round_id;
  delete from public.rr_turns t where t.round_id = p_round_id;
  insert into public.rr_turns (round_id, seq, user_id)
  select p_round_id, row_number() over (order by random()), u
    from unnest(v_ids[2:]) u;
end $$;

alter table public.profiles add column if not exists last_seen_at timestamptz;

-- 참가자 화면이 주기적으로 부른다. 쓰기 부담을 줄이려고 30초 안에 다시 부르면 갱신하지 않는다.
create function public.touch_seen()
returns void
language sql security definer set search_path = ''
as $$
  update public.profiles p
     set last_seen_at = now()
   where p.id = auth.uid()
     and (p.last_seen_at is null or p.last_seen_at < now() - interval '30 seconds');
$$;

drop function public.admin_users();
create function public.admin_users()
returns table (user_id uuid, display_name text, email text, team text, method text, is_admin boolean,
               last_seen_at timestamptz)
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
           p.last_seen_at
      from auth.users u
      left join public.profiles p on p.id = u.id
     order by p.display_name nulls last, u.email;
end $$;

revoke execute on function public.touch_seen(), public.admin_users() from public, anon;
grant execute on function public.touch_seen(), public.admin_users() to authenticated;
