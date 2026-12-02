# 미라콤아이앤씨 People팀 2026 송년회 미니게임

Next.js(App Router) + Supabase + Tailwind. 화면: `/`(참가자, 진행에 따라 자동 전환), `/leaderboard`(모바일 순위), `/dashboard`(프로젝터용 16:9), `/welcome`(로그인 없는 행사 안내), `/host`(사회자), `/admin`(팀 배정).

## 1. Supabase 설정

1. [supabase.com](https://supabase.com)에서 프로젝트를 만듭니다. 행사장과 가까운 리전(Seoul)을 권장합니다.
2. **SQL Editor**에서 `supabase/migrations/`의 파일을 번호 순서대로(`0001` → `0012`) 전체를 붙여 넣고 **한 번씩** 실행합니다.
3. **Project Settings → API Keys**에서 Project URL과 publishable key를 확인합니다.
4. `.env.example`을 `.env.local`로 복사해 두 값을 넣습니다. secret(service role) 키는 앱에 필요 없으니 넣지 마세요. (7의 리허설 스크립트를 실행할 때만 환경 변수로 잠깐 사용합니다.)

## 2. 로그인 설정 (Google, 카카오)

### Google

1. [Google Cloud Console](https://console.cloud.google.com)에서 **Google Auth Platform**을 설정합니다. 대상은 **외부(External)** 이며, 게시 상태를 **프로덕션**으로 바꿉니다. (테스트 상태에서는 등록한 사용자만 로그인됩니다.)
2. **클라이언트 만들기 → 웹 애플리케이션**
   - 승인된 리디렉션 URI: `https://<프로젝트>.supabase.co/auth/v1/callback`
3. Supabase **Authentication → Sign In / Providers → Google**에 클라이언트 ID와 비밀번호를 입력합니다.
4. Supabase **Authentication → URL Configuration**
   - Site URL: 배포 주소 (예: `https://xxx.vercel.app`)
   - Redirect URLs: `http://localhost:3000/**`, `https://xxx.vercel.app/**`

### 카카오

1. [카카오 디벨로퍼스](https://developers.kakao.com)에서 애플리케이션을 만듭니다.
2. **앱 → 일반 → 비즈니스 정보**에서 **개인 개발자 비즈 앱**으로 전환합니다. 본인인증과 약관 동의가 필요합니다. 이메일 동의항목을 켜기 위한 단계입니다.
3. **카카오 로그인**을 활성화(ON)합니다.
4. **동의항목**에서 닉네임, 프로필 사진, 카카오계정(이메일)을 모두 설정합니다. 이메일은 선택 동의로 둡니다. Supabase가 세 항목을 항상 요청하므로 하나라도 빠지면 `KOE205` 오류가 납니다.
5. **플랫폼 키**의 REST API 키에서
   - 카카오 로그인 Redirect URI: `https://<프로젝트>.supabase.co/auth/v1/callback`
   - Client Secret 코드를 확인하고 **활성화**합니다.
6. Supabase **Authentication → Sign In / Providers → Kakao**
   - 활성화하고, Client ID에 REST API 키, Client Secret에 위 코드를 입력합니다.
   - **Allow users without an email**을 켭니다. (이메일 동의를 거부한 사용자도 로그인할 수 있게)

URL Configuration은 Google 4번 설정을 함께 씁니다. Client Secret은 저장소나 `.env.local`에 넣지 않습니다.

## 3. 실행과 배포

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # DB 규칙 + 화면 로직 테스트
npm run lint
npm run typecheck
npm run build
```

Vercel: 저장소를 가져오기(또는 `npx vercel`) → 환경 변수 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` 등록 → 배포 → 2의 Google 4번(URL Configuration)을 배포 주소로 갱신합니다.

## 4. 행사 전 점검

- [ ] 실제 휴대폰(사내 Wi-Fi, LTE)으로 로그인 → 이름 확인 → 3회 플레이
- [ ] 카카오톡 채팅방에서 링크를 눌러 열린 인앱 브라우저로 카카오 로그인 확인 (이메일 동의를 거부한 경우 포함)
- [ ] 두 기기에서 플레이할 때 리더보드·대시보드가 바로 바뀌는지 확인 (15초 이상 걸리면 Realtime 연결 확인)
- [ ] 예상 인원이 Supabase 요금제의 **Realtime 동시 접속 한도** 안인지 확인
- [ ] 무료 프로젝트는 오래 쓰지 않으면 일시 중지되므로 당일 아침에 접속 확인
- [ ] 지연 분포 확인(아래 SQL) 후 필요하면 허용치 조정
- [ ] `/admin`에서 팀 배정 확인 (미배정 로그인 사용자가 없는지)
- [ ] 휴대폰 여러 대(iPhone·Android 포함)로 대기 → 7.77 → 줄다리기 → 최종 결과까지 리허설
- [ ] 리허설 중 Supabase의 Realtime 보고서에서 메시지 한도를 넘지 않는지 확인
- [ ] `/host`의 **기록 전체 초기화**로 테스트 기록 삭제

## 5. 운영 SQL (Supabase SQL Editor)

```sql
-- 지연 분포: 서버 시간 - 기기 시간 (ms)
select status, count(*), min(server_elapsed_ms - client_elapsed_ms),
       percentile_cont(0.95) within group (order by server_elapsed_ms - client_elapsed_ms) as p95,
       max(server_elapsed_ms - client_elapsed_ms)
from attempts where stopped_at is not null group by status;

-- 허용 지연 조정 (운영 값 5000ms. 마이그레이션 직후의 값은 800ms)
update games set config = jsonb_set(config, '{max_lag_ms}', '5000') where id = 'stopwatch-777';

-- 시상 전 확인: 상위 기록의 도전 내역
select s.display_name, s.user_id, a.attempt_no, a.status, a.result_value,
       a.server_elapsed_ms - a.client_elapsed_ms as lag_ms, a.id as attempt_id
from scores s join attempts a using (game_id, user_id)
where s.game_id = 'stopwatch-777'
order by s.rank_value, s.achieved_at, a.attempt_no limit 60;

-- 네트워크 문제로 무효가 된 기록 인정
select approve_attempt('<attempt_id>');

-- 특정 참가자를 순위에서 제외 (도전 횟수는 유지)
delete from scores where game_id = 'stopwatch-777' and user_id = '<user_id>';

-- 이름 수정
update profiles set display_name = '새이름' where id = '<user_id>';
update scores set display_name = '새이름' where user_id = '<user_id>';

-- 테스트 기록 전체 삭제 (되돌릴 수 없음. 행사 시작 전에만)
delete from scores;
delete from attempts;
```

삭제한 기록은 대시보드에 최대 15초 뒤 반영됩니다.

### 관리자 화면 (`/admin`)

전체 또는 도전 횟수를 모두 쓴 사람을 초기화합니다. 도전 횟수와 순위 기록이 함께 삭제되며 되돌릴 수 없습니다. 마지막 도전이 진행 중인 사람은 "모두 쓴 사람" 초기화에서 제외됩니다. 참가자는 게임 화면을 새로고침해야 다시 도전할 수 있습니다.

1. 1의 마이그레이션을 모두 실행합니다.
2. 아래 SQL로 관리자 이메일을 등록합니다. (소문자로 입력. 로그인 전에 등록해도 됩니다.) `/host`와 `/admin`은 등록한 관리자만 열 수 있습니다.

```sql
insert into admin_emails values ('관리자@gmail.com');
```

관리자 해제: `delete from admin_emails where email = '관리자@gmail.com';`
(이전 방식인 `admins` 테이블에 등록한 계정도 계속 관리자입니다.)

## 6. 기록 판정과 한계

- **시작 버튼을 누르는 순간** 서버가 1회를 차감합니다. 새로고침이나 여러 탭으로 늘릴 수 없고, 중단한 도전은 돌려주지 않습니다.
- 공식 기록은 기기에서 잰 값(0.01초 미만 버림)입니다. 서버가 잰 시간과의 차이가 `-100ms ~ +5000ms`를 벗어나거나 60초를 넘으면 무효입니다. (새로 설치하면 5의 "허용 지연 조정" SQL을 실행해야 `+5000ms`가 됩니다.)
- 개발 지식이 있는 사람은 이 허용 범위 안에서 값을 조작할 수 있습니다. 상품이 걸린 순위는 위의 SQL로 확인하세요.
- 모든 Google·카카오 계정이 로그인할 수 있지만, 게임은 **팀이 배정된 사람**만 참여합니다. 한 사람에게 계정 두 개를 배정하지 않도록 확인하세요.
- Google과 카카오의 확인된 이메일이 같으면 Supabase가 같은 사용자로 연결합니다. 이메일이 다르거나 없으면 별도 계정이 되므로, `/admin`에서 같은 이름이 있는지 확인하세요.
- 줄다리기의 초당 탭 제한은 과도한 값만 막습니다. 제한에 맞춘 자동 입력은 구별할 수 없습니다.

## 7. 행사 진행

### 팀 배정 (`/admin`)

- 4팀(기본 1팀~4팀, 팀당 정원 8명)의 이메일 목록을 붙여 넣으면 로그인할 때 팀이 정해집니다. 확인된 이메일에만 적용됩니다.
- 팀은 **호스트만** 정합니다. 팀이 없는 사람은 로그인 후 "팀 배정을 기다리고 있어요" 대기 화면(`/waiting`)을 보고, 호스트가 `/host`에서 배정하면 새로고침 없이 내 팀 화면으로 넘어갑니다. 참가자가 팀을 고르는 기능은 DB 함수까지 제거했습니다(`0012`).
- 정원(기본 8명)은 **참고용**입니다. 로그인 전 사전 배정 이메일도 인원에 포함하며, 호스트 배정은 정원을 넘겨도 되고 `/host`에 "정원 초과" 경고만 표시됩니다.
- 4개 팀명(최대 10자)과 정원은 `/host`의 **팀 설정**에서 바꾸며 모든 화면에 바로 반영됩니다.
- `/host`의 팀 배정: 미배정 참가자가 맨 위에 모이고 인원이 크게 표시됩니다. 참가자마다 팀 버튼으로 배정·이동하며, **남은 인원 랜덤 배정**은 인원이 적은 팀부터 고르게 넣습니다. 호스트·관리자 계정은 미배정 인원에 세지 않습니다.
- 팀 수·팀 색·표시 순서는 `teams` 테이블(`color`, `sort_order`, `active`)이 정하고 모든 화면이 같은 색을 씁니다. 줄다리기 토너먼트는 활성 팀이 4개일 때만 진행할 수 있습니다.
- `/host`의 참가자 목록에서 팀을 옮기거나 미배정으로 되돌립니다. 게임 진행 중에는 팀원을 옮길 수 없습니다(미배정자 배정은 가능). 미배정으로 되돌린 사람은 다시 직접 고를 수 있고, 이메일 목록을 다시 저장하면 사전 배정으로 돌아갑니다.
- 7.77 점수는 **기록을 낸 시점의 팀**에 남습니다. 나중에 팀을 옮겨도 이미 얻은 점수는 이동하지 않습니다.
- **기록 전체 초기화**는 직접 고른 팀을 지우지 않습니다. 리허설 후에는 참가자 목록에서 미배정으로 되돌리세요.
- 실제 이메일 목록은 저장소에 넣지 않습니다.

### 사회자 (`/host`)

`게임 시작 → 게임 종료 → 결과 공개 → 다음 스테이지` 순서로 누릅니다.

- 진행 중인 게임만 기록을 제출할 수 있습니다. 7.77은 종료 전에 시작한 도전을 종료 후 15초까지 받습니다.
- 팀 점수는 **결과 공개** 때 반영됩니다. 개인전은 팀이 정해진 전체 참가자 N명 중 순위로 1등 N점 … N등 1점(미참여 0점)이고, 줄다리기는 토너먼트 최종 순위별 1위 80 / 2위 60 / 3위 45 / 4위 25점(합계 210)입니다.
- 배점은 `/host`의 **배점 설정**(`event_settings` 테이블)에서 바꿉니다. 개인전 1등 점수를 비워 두면 참가자 수 N이 쓰입니다. 응원 점수는 따로 합산합니다.
- 종료한 게임을 다시 시작하면 그 스테이지의 공개와 점수가 취소됩니다. 사용한 도전 횟수는 유지됩니다.
- 대시보드는 `/dashboard`를 프로젝터에 띄워 두면 자동으로 바뀝니다.

### 환영 안내 페이지 (`/welcome`)

- 로그인 없이 열리는 행사 안내 페이지입니다. 카카오톡 등으로 링크(`https://<운영 주소>/welcome`)를 공유하면 제목·설명·썸네일이 미리보기로 뜹니다. 썸네일은 `public/og-image.png`(1200×630)이며, 현수막(`public/banner.png`)을 바꾸면 `node scripts/make-og.mjs`로 다시 만드세요.
- 내용은 `/host`의 **환영 메시지 · 행사 정보**에서 편집합니다. 저장하면 `/welcome`, 참가자 대기 화면, 대시보드 대기 화면에 바로 반영됩니다. 참고 사항과 지도 링크는 비우면 숨겨지고, 지도 링크는 `https://`로 시작해야 합니다.
- 로그인 직후의 이름 확인 화면은 `/welcome`에서 `/confirm-name`으로 옮겼습니다.
- 현수막은 대시보드의 대기·최종 결과 화면, 참가자 최종 결과 화면, `/welcome` 맨 위에 쓰입니다.

### 응원 점수 (`/host`)

- **👏 응원 점수** 패널에서 팀별로 +5 / +10 / +20 / -5를 누르거나 점수를 직접 입력해 줍니다. 사유는 버튼(응원상·단합상·베스트 드레서·매너상)이나 직접 입력이며, 줄 때마다 "○○팀에 +10점(응원상) 줄까요?" 확인이 뜹니다.
- 지급하면 대시보드 가운데에 2.8초간 크게 표시되고(어떤 화면 위에서도), 해당 팀 점수판 숫자가 올라갑니다. 사운드를 켜 둔 경우 짧은 효과음도 납니다. 여러 건을 연달아 주면 순서대로 보여 줍니다.
- 실수는 내역의 **취소**로 되돌립니다. 취소한 항목은 점수에서 빠지고 내역에는 "취소됨"으로 남습니다.
- 응원 점수는 `team_bonus` 테이블에 따로 기록하고, 팀 종합 점수는 게임 점수 + 응원 점수입니다. "기록 전체 초기화"는 응원 점수도 지웁니다. 리더보드의 팀 종합 탭에는 응원 점수 항목과 사유별 내역이 표시됩니다.

### 리더보드 (`/leaderboard`)

- 탭: 🏆 팀 종합 → 게임별(등록 순서). 시작 전 게임은 "곧 시작", 진행 중인 게임은 LIVE 배지가 붙습니다.
- 팀 종합: 팀별 누적 점수와 게임별 획득 점수 표(결과 공개 후 반영). 팀명은 `/host`에서 정한 이름입니다.
- 7.77: 개인 순위 + 팀 색 배지, 내 순위 강조. 줄다리기: 승리 팀·팀별 총 탭 수·1인당 평균, 파워 클리커 TOP 10, 여러 판이면 판별 결과.
- 대시보드는 진행 중인 게임을 자동으로 보여 주고, 대기·최종 결과에서는 팀 종합 표를 보여 줍니다. 줄다리기는 끝나면 장면 아래에 결과가 붙습니다.
- 줄다리기 탭 수는 Realtime 변경 알림이 없어 진행 중에는 3초마다 다시 읽습니다. 무승부로 다시 시작해도 무승부 판은 기록으로 남습니다.

### 대시보드 사운드

- 소리는 `/dashboard`에서만 납니다. 브라우저 정책상 화면 위쪽의 **🔊 사운드 켜기**를 한 번 눌러야 합니다. (새로고침하면 다시 눌러야 합니다.)
- `/host`의 **대시보드 사운드**에서 음량, 음소거, BGM 끄기를 조절하면 바로 반영됩니다. (BGM 끄기는 배경음악만 끄고 효과음·북소리는 유지합니다.)
- 음원은 `public/sounds/`에 아래 이름으로 넣으면 합성음 대신 쓰입니다. 없는 파일은 합성음으로 대체됩니다. 코드는 `src/lib/sound.ts`의 `SOUND_FILES`에 모여 있습니다.

| 파일 | 용도 |
|---|---|
| `bgm-lobby.mp3` | 대기·준비·결과 후 연말 BGM (반복) |
| `bgm-tense.mp3` | 7.77 진행 중 긴장감 BGM (반복) |
| `tug-beat.mp3` | 줄다리기 응원 북소리 비트 (반복, 마지막 5초는 1.5배속) |
| `crowd.mp3` | 접전(차이 10% 이내) 함성 (반복) |
| `drumroll.mp3` | 결과 발표 드럼롤 (반복되므로 이음새가 자연스러운 파일) |
| `beep.mp3` | 3-2-1 카운트다운 |
| `whistle.mp3` | 시작·종료 호루라기 |
| `tick.mp3` | 마지막 5초 째깍 |
| `fanfare.mp3` | 팡파르 (7.77 적중, 결과 발표, 승리 팀) |
| `applause.mp3` | 박수 |
| `bonus.mp3` | 응원 점수를 줄 때 짧은 효과음 |
| `penalty.mp3` | 응원 점수를 깎을 때 짧은 효과음 |

### 팀 줄다리기

4팀 토너먼트입니다: 준결승 1 → 준결승 2 → 3·4위전 → 결승. 기존 1:1 줄다리기 화면과 판정을 그대로 씁니다.

1. `/host`의 **토너먼트 대진**에서 `🎲 랜덤 추첨`(대시보드에 추첨 연출) 또는 `직접 정하기`로 준결승 대진을 정합니다. 경기가 시작되면 바꿀 수 없고, 처음부터 다시 하려면 `토너먼트 초기화`를 누릅니다.
2. 경기마다 `경기 시작`을 누르면 3-2-1 뒤 15초간 진행하고, 마감 3초 후 자동으로 집계·발표합니다. 승자는 다음 경기(결승 / 3·4위전)에 자동으로 올라갑니다.
3. 경기에 나온 두 팀만 연타할 수 있고, 나머지 팀 휴대폰에는 "응원 중! ○○팀 vs ○○팀"과 실시간 줄 상황이 보입니다. 대시보드에는 대진표가 표시됩니다.
4. 결승과 3·4위전이 끝나면 최종 1~4위가 확정되어 배점이 자동으로 반영됩니다(`결과 공개`를 따로 누르지 않습니다).

- 마감 전에 `경기 중단`을 누르면 그 판은 무효이며 같은 경기를 다시 시작합니다. 동점이면 `경기 시작`으로 다시 겨룹니다.
- 판정 방식(1인당 평균 / 팀 합계)은 시작 전에 `/host`에서 고릅니다. 평균은 게임 화면을 연 팀원 전체(0회 포함)로 나눕니다.
- iPhone 브라우저는 웹 진동을 지원하지 않습니다.
- 깃발은 판정 방식(평균 또는 합계)의 값으로 `(오른쪽 팀 − 왼쪽 팀) / (왼쪽 팀 + 오른쪽 팀)`을 구해 3배 확대하며, 가운데에서 화면 폭의 40%까지 움직입니다.

### 가짜 참가자로 리허설

`scripts/tug-bots.mjs`는 팀마다 5명씩의 임시 계정을 만들어 무작위 속도로 연타합니다. **실제 DB를 사용하므로 행사 중에는 실행하지 마세요.**

```powershell
$env:SUPABASE_SECRET_KEY="sb_secret_..."   # Project Settings → API Keys. 파일에 저장하지 않습니다.
npm run bots                                # 준비되면 /host에서 줄다리기 [게임 시작]
Remove-Item Env:SUPABASE_SECRET_KEY
```

- 끝낼 때 Ctrl+C를 누르면 임시 계정을 지웁니다. 창을 그냥 닫았다면 `npm run bots -- --cleanup`을 실행합니다.
- 계정을 지워도 승리 결과와 팀 점수는 남습니다. 리허설 후 `/host`의 **기록 전체 초기화**를 누르세요.
- 시간·초당 제한은 `games.config`에서 바꿉니다.

```sql
update games set config = jsonb_set(config, '{duration_s}', '20') where id = 'tug-of-war';
update games set config = jsonb_set(config, '{max_taps_per_sec}', '12') where id = 'tug-of-war';
```

## 8. 게임 추가와 순서 변경

1. `games` 테이블에 행을 추가합니다. (`mode`: `individual` 또는 `team`, `rank_by`: 순위 기준)
2. `stages` 테이블에 행을 추가합니다. 진행 순서는 `sort_order`입니다.
3. 개인전은 `src/games/<id>/`에 플레이 컴포넌트를 만들고 `src/games/registry.ts`에 등록합니다. 팀전은 `engine` 설정이 없으면 현장 게임으로 보고 `/host`에서 승리 팀을 선택합니다.
4. 현재 `start_attempt`/`stop_attempt`는 **목표 시간에 가까울수록 이기는 시간 게임**용입니다. 판정 방식이 다르면 새 마이그레이션에 전용 함수를 추가하고, `scores.rank_value`(작을수록 상위)에 맞춰 저장하세요.

리더보드(`/leaderboard`)와 대시보드는 `games`·`stages` 설정만 보고 탭과 정렬을 만듭니다. 탭은 `games.sort_order` 순서이고, 맨 앞에 🏆 팀 종합이 붙습니다.

| `rank_by` | 정렬 | 기본 표시 |
|---|---|---|
| `closest_to_target` | 목표(`target_value`)와의 차이가 작은 순 | `7.77초` + 차이 |
| `most_taps` | 값이 큰 순 | `N회` |
| `shortest_time` | 값이 작은 순 | `7.77초` |

`registry.ts`에 `formatResult`/`formatDetail`을 등록하면 게임 전용 표시가 우선합니다. `config.engine = 'tug'`인 팀 게임은 팀 결과와 개인 탭 수 순위(파워 클리커)를 보여 주고, 그 밖의 팀 게임은 팀 종합 점수만 반영됩니다.

```sql
-- 예: 순서 바꾸기 (sort_order는 겹칠 수 없습니다)
update stages set sort_order = 35 where id = 'stopwatch-777';
```

색상은 `src/app/globals.css`의 `@theme`에서, 로고는 `public/logo.png`에서 바꿉니다.

### 입장 오픈 (`/host`)

- `/host` 맨 위의 **참가자 입장** 상태(🟢 오픈 / 🔴 닫힘)와 토글로 정합니다. 기본값은 **닫힘**이며 `0011_entry_open.sql`이 필요합니다.
- 닫혀 있으면 `/welcome`에는 입장 버튼 대신 "곧 시작됩니다" 안내만 보이고, 호스트·관리자가 아닌 사람이 `/`·`/login`·`/leaderboard` 등을 주소로 직접 열면 `/welcome`으로 돌아갑니다. 열면 새로고침 없이 "미니게임 입장하기" 버튼이 나타납니다(상태는 최대 2초 캐시).
- 호스트가 로그인할 수 있도록 `/host`, `/admin`, 그리고 `next`가 그 둘인 `/login`은 닫혀 있어도 열려 있습니다. 관리자가 아니면 그 페이지는 보이지 않습니다. 이미 게임 화면을 열어 둔 참가자는 새로고침하기 전까지 유지됩니다.
- 대시보드(`/dashboard`)도 닫혀 있는 동안에는 관리자 계정으로 로그인해야 열립니다.
