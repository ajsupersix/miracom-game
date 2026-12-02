-- 팀 색을 어두운 남색 배경에서 더 잘 보이고 서로 더 잘 구분되게 바꾼다. SQL Editor에서 한 번 실행합니다.
-- 3팀 파랑(#2f8cf0)이 브랜드 색(CI Blue #007dc5)과 비슷해 버튼과 헷갈렸고, 4팀 보라(#9b5de5)는 글자 대비가 낮았다.
-- 기본 색 그대로인 팀만 바꾸므로, 직접 바꾼 색은 건드리지 않는다.
update public.teams set color = '#ff6b6b' where id = 'A' and color = '#e5484d';  -- 코랄 레드
update public.teams set color = '#34c98b' where id = 'B' and color = '#1f9d6b';  -- 에메랄드
update public.teams set color = '#38bdf8' where id = 'C' and color = '#2f8cf0';  -- 스카이 시안 (브랜드 파랑보다 밝고 청록 쪽)
update public.teams set color = '#b794f6' where id = 'D' and color = '#9b5de5';  -- 라벤더 바이올렛
