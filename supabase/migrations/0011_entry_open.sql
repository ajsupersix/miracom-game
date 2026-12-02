-- 입장 오픈 토글. 0010_four_teams.sql 다음에 SQL Editor에서 한 번 실행합니다.
-- 닫혀 있으면(기본값) /welcome에 입장 버튼이 보이지 않고, 호스트·관리자가 아닌 사람은 다른 페이지로 들어갈 수 없습니다.
-- /welcome은 로그인 없이 열리므로 event_info(anon 읽기 허용, Realtime 발행)에 함께 둡니다.

alter table public.event_info add column entry_open boolean not null default false;

create function public.host_set_entry_open(p_open boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_open is null then raise exception 'INVALID_INFO'; end if;
  update public.event_info e set entry_open = p_open, updated_at = clock_timestamp() where true;
end $$;

revoke execute on function public.host_set_entry_open(boolean) from public, anon, authenticated;
grant execute on function public.host_set_entry_open(boolean) to authenticated;
