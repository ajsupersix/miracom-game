-- 송년회 환영 메시지와 행사 정보(일시·장소·주소·참고 사항·지도 링크).
-- 0006_sound_settings.sql 다음에 SQL Editor에서 한 번 실행합니다.
-- /welcome은 로그인 없이 열리므로 anon도 읽을 수 있습니다. 수정은 관리자만 합니다.

create table public.event_info (
  id boolean primary key default true check (id),            -- 행은 하나뿐
  welcome_message text not null default E'소중한 한 해를 함께한 여러분,\n환영합니다!' check (char_length(welcome_message) <= 200),
  event_at text not null default '' check (char_length(event_at) <= 100),
  venue text not null default '' check (char_length(venue) <= 100),
  address text not null default '' check (char_length(address) <= 200),
  notes text not null default '' check (char_length(notes) <= 500),
  naver_url text not null default '' check (naver_url = '' or (naver_url ~ '^https://[^[:space:]]+$' and char_length(naver_url) <= 500)),
  kakao_url text not null default '' check (kakao_url = '' or (kakao_url ~ '^https://[^[:space:]]+$' and char_length(kakao_url) <= 500)),
  tmap_url text not null default '' check (tmap_url = '' or (tmap_url ~ '^https://[^[:space:]]+$' and char_length(tmap_url) <= 500)),
  updated_at timestamptz not null default clock_timestamp()
);
insert into public.event_info (id) values (true);

alter table public.event_info enable row level security;
revoke all on public.event_info from anon, authenticated;
grant select on public.event_info to anon, authenticated;
create policy "read event info" on public.event_info for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.event_info;

create function public.host_set_event_info(
  p_welcome text, p_event_at text, p_venue text, p_address text, p_notes text,
  p_naver_url text, p_kakao_url text, p_tmap_url text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_welcome text := btrim(coalesce(p_welcome, ''), E' \t\r\n');
  v_event_at text := btrim(coalesce(p_event_at, ''));
  v_venue text := btrim(coalesce(p_venue, ''));
  v_address text := btrim(coalesce(p_address, ''));
  v_notes text := btrim(coalesce(p_notes, ''), E' \t\r\n');
  v_naver text := btrim(coalesce(p_naver_url, ''));
  v_kakao text := btrim(coalesce(p_kakao_url, ''));
  v_tmap text := btrim(coalesce(p_tmap_url, ''));
  v_url text;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if char_length(v_welcome) > 200 or char_length(v_event_at) > 100 or char_length(v_venue) > 100
     or char_length(v_address) > 200 or char_length(v_notes) > 500 then
    raise exception 'INVALID_INFO';
  end if;
  foreach v_url in array array[v_naver, v_kakao, v_tmap] loop
    if v_url <> '' and (v_url !~ '^https://[^[:space:]]+$' or char_length(v_url) > 500) then
      raise exception 'INVALID_URL';
    end if;
  end loop;
  update public.event_info e
     set welcome_message = v_welcome, event_at = v_event_at, venue = v_venue, address = v_address,
         notes = v_notes, naver_url = v_naver, kakao_url = v_kakao, tmap_url = v_tmap,
         updated_at = clock_timestamp()
   where true;
end $$;

revoke execute on function public.host_set_event_info(text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.host_set_event_info(text, text, text, text, text, text, text, text)
  to authenticated;
