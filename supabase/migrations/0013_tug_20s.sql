-- 줄다리기 한 경기 시간을 15초에서 20초로 늘린다. SQL Editor에서 한 번 실행합니다.
-- 이미 시작한 경기에는 영향이 없고, 다음 경기부터 적용됩니다. (경기 시작 시 이 값을 읽어 라운드에 저장하기 때문)
-- 다시 바꾸려면 아래 20을 원하는 초(1~120)로 바꿔 실행하면 됩니다.
update public.games
   set config = jsonb_set(config, '{duration_s}', '20')
 where id = 'tug-of-war';
