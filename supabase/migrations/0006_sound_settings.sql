-- 대시보드 사운드 설정(음량·음소거·BGM 끄기). 사회자가 바꾸면 대시보드가 Realtime으로 받습니다.
-- 0005_team_names_selfjoin.sql 다음에 SQL Editor에서 한 번 실행합니다.

create table public.sound_settings (
  id boolean primary key default true check (id),            -- 행은 하나뿐
  volume int not null default 70 check (volume between 0 and 100),
  muted boolean not null default false,
  bgm_off boolean not null default false,
  updated_at timestamptz not null default clock_timestamp()
);
insert into public.sound_settings (id) values (true);

alter table public.sound_settings enable row level security;
revoke all on public.sound_settings from anon, authenticated;
grant select on public.sound_settings to authenticated;
create policy "read sound settings" on public.sound_settings for select to authenticated using (true);
alter publication supabase_realtime add table public.sound_settings;

create function public.host_set_sound(p_volume int, p_muted boolean, p_bgm_off boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_volume is null or p_volume not between 0 and 100 or p_muted is null or p_bgm_off is null then
    raise exception 'INVALID_SOUND';
  end if;
  update public.sound_settings s
     set volume = p_volume, muted = p_muted, bgm_off = p_bgm_off, updated_at = clock_timestamp()
   where true;
end $$;

revoke execute on function public.host_set_sound(int, boolean, boolean) from public, anon, authenticated;
grant execute on function public.host_set_sound(int, boolean, boolean) to authenticated;
