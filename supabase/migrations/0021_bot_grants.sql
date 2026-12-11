-- 부하 테스트 스크립트(scripts/*-bots.mjs)가 secret key로 직접 읽고 쓰는 테이블 권한.
-- secret key(service_role)는 RLS를 건너뛰지만 테이블 grant는 따로 필요하다.
grant select on public.teams to service_role;
grant select, insert, update on public.team_members to service_role;
grant select, insert on public.admins to service_role;
grant select, delete on public.rr_rounds to service_role;
