-- 팀 배정은 호스트만 한다. 0011_entry_open.sql 다음에 SQL Editor에서 한 번 실행합니다.
--
-- - 참가자가 스스로 팀을 고르는 choose_team을 없앤다. team_members·team_emails는 참가자에게 쓰기 권한이 없다.
-- - admin_users에 관리자 여부를 추가해, 호스트·관리자 계정이 "미배정 참가자"로 세어지지 않게 한다.
-- - admin_assign_unassigned: 이름을 확인한 미배정 참가자를 인원이 적은 팀부터 고르게 배정한다. (정원은 참고용)
-- 팀은 0010에서 A~D 4개가 만들어져 있어야 합니다. (host 화면의 팀명 칸은 teams 테이블의 활성 팀 수만큼 생깁니다.)

drop function public.choose_team(text);

-- 호스트·관리자 계정 여부 (is_admin()과 같은 규칙을 임의의 사용자에게 적용)
create function public.is_admin_user(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = p_user_id)
      or exists (select 1 from auth.users u join public.admin_emails e on e.email = lower(u.email)
                  where u.id = p_user_id and u.email_confirmed_at is not null);
$$;

drop function public.admin_users();
create function public.admin_users()
returns table (user_id uuid, display_name text, email text, team text, method text, is_admin boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
    select u.id, p.display_name, u.email::text, public.team_of(u.id),
           case when public.team_of(u.id) is null then null
                else coalesce((select m.source from public.team_members m where m.user_id = u.id), 'email') end,
           public.is_admin_user(u.id)
      from auth.users u
      left join public.profiles p on p.id = u.id
     order by p.display_name nulls last, u.email;
end $$;

-- 미배정 참가자(이름을 확인했고 관리자가 아닌 사람)를 인원이 가장 적은 팀에 한 명씩 넣는다. 반환값은 배정한 인원.
create function public.admin_assign_unassigned()
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid;
  v_team text;
  v_count int := 0;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  -- 선택·이동과 순서를 맞춘다.
  perform pg_advisory_xact_lock(hashtextextended('team-roster', 0));
  for v_user in
    select u.id
      from auth.users u
      join public.profiles p on p.id = u.id
     where public.team_of(u.id) is null and not public.is_admin_user(u.id)
     order by random()
  loop
    select t.id into v_team from public.teams t where t.active
     order by public.team_size(t.id), random() limit 1;
    if v_team is null then raise exception 'NO_TEAM'; end if;
    insert into public.team_members (user_id, team, source) values (v_user, v_team, 'admin')
    on conflict (user_id) do update set team = excluded.team, source = excluded.source;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

revoke execute on function public.is_admin_user(uuid), public.admin_users(), public.admin_assign_unassigned()
  from public, anon, authenticated;
grant execute on function public.admin_users(), public.admin_assign_unassigned() to authenticated;
