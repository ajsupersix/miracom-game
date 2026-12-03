# 수정 계획 1203: 접속자 수, 가입자 삭제, 게임 설정 저장 오류

2026-12-03 승인된 계획.

## Context

테스트 중 발견한 문제 3가지가 있다.
1. 호스트 화면의 접속자 수가 실제와 달라 게임을 진행할 수 없다.
2. 가입자 데이터를 지울 방법이 없다.
3. 릴레이 그림 퀴즈의 그리기 시간을 저장하면 "네트워크" 오류가 난다.

세 가지 모두 원인을 코드와 마이그레이션에서 찾았다. 목표는 꼭 필요한 만큼만 고치는 것이다. 같은 일이 다시 생기지 않도록 오류 원인을 화면과 서버 로그에 남기고, WHERE 누락을 자동으로 잡는 테스트를 추가한다.

이미 정한 결정 (2026-12-03):
- 접속 상태는 색 점과 글자로 표시한다. 이모지는 쓰지 않는다 (unslop A안 유지).
- 삭제는 Server Action에서 처리한다.
- `team_emails`(이메일 사전 배정)는 전체 삭제에서 제외한다.

---

## 1. 문제별 원인 (근거)

### [문제 1] 접속자 수 불일치

**원인 A (핵심 버그): 호스트 화면이 접속 현황 채널에 두 번 들어간다.**
- 릴레이 스테이지일 때 `/host`는 `OnlineSummary`(`HostPanel.tsx:148`)와 `RelayPanel`(`HostPanel.tsx:154`)을 함께 그린다. 두 컴포넌트가 각각 `useOnlineUsers()`를 부른다 (`OnlineSummary.tsx:14`, `RelayPanel.tsx:46`).
- `joinSharedChannel`(`src/lib/supabase/shared-channel.ts:18-19`)은 같은 이름의 채널을 먼저 지우고 새로 만든다. 그래서 나중에 들어간 쪽이 먼저 들어간 쪽의 채널을 없애고, 한쪽 목록은 멈춘다 (대개 0명).
- 릴레이는 이 목록(`p_online`)을 서버의 `rr_assign`(`0014_relay_draw.sql:117-128`)에 보낸다. 멈춘 목록이 가면 `NOT_ENOUGH_PLAYERS`가 나서 게임 진행이 막힌다.

**원인 B: 세는 대상과 표시가 섞여 있다.**
- 접속을 알리는 곳은 `/`(`EventScreen.tsx:35`)와 `/leaderboard`(`LeaderboardView.tsx:34`) 두 곳뿐이다. 팀 미배정 사용자는 `/waiting`으로 보내지는데, 거기서는 접속을 알리지 않는다. 그래서 "미배정 접속" 수는 늘 0명이다.
- 상단의 "접속 중 N명"(`OnlineSummary.tsx:38`)은 관리자(리더보드를 연 호스트)까지 센다. 반면 팀별 수는 관리자를 뺀다. 그래서 합계와 팀별 수가 맞지 않는다.
- 대시보드와 호스트 화면은 접속을 알리지 않으므로 수에 섞이지 않는다.

**원인 C: 끊김에 약하다.**
- `usePresence.ts`는 `SUBSCRIBED` 상태만 처리한다. `CHANNEL_ERROR`, `TIMED_OUT`, `CLOSED`, `visibilitychange`는 처리하지 않는다. 마지막 접속 시각을 DB에 남기지 않고, 폴링 같은 대비책도 없다.
- 상황별 동작:
  - 휴대폰 화면이 꺼지거나 앱을 전환하면 소켓이 끊기고 수에서 빠진다.
  - 다시 켜지면 라이브러리가 자동으로 다시 들어오긴 하지만, 소켓이 반쯤 살아 있으면 한동안 접속으로 남을 수 있다. (실제 기기에서 확인하지는 못했다.)
  - 새로고침하면 잠깐 빠졌다가 돌아온다.
  - 여러 탭을 열어도 사용자 id 기준으로 1명으로 센다. (정상)

**게임 진행을 막는 곳:** 릴레이(`rr_assign`) 한 곳뿐이다. 스테이지 시작/다음, 줄다리기, 팀 배정 버튼은 접속자 수와 무관하다.

### [문제 2] 가입자 삭제

- 지금 있는 "기록 전체 초기화"(`host_reset_all`, `0003:379`, `0014:617`)는 기록만 지운다. 계정, 프로필, 팀 배정은 남는다.
- 서비스 롤 키를 쓰는 서버 코드가 없다. Auth 사용자는 서비스 롤 키로만 지울 수 있다.
- 외래 키 동작:
  - `auth.users`를 지우면 `profiles`, `team_members`, `admins`가 함께 지워진다 (cascade).
  - `profiles`가 지워지면 `attempts`, `scores`, `tug_players`도 지워진다.
  - 하지만 `rr_rounds.guesser_id`와 `rr_turns.user_id`는 `set null`이다. 그래서 그림 데이터(`rr_turns.strokes`)는 사람만 지워진 채 남는다. 전체 삭제 때는 기록 초기화를 먼저 실행해 그림을 지워야 한다.
- Storage 버킷은 없다. 그림은 JSONB로 DB에 있다.

### [문제 3] 릴레이 설정 저장 오류

**원인: `host_rr_set_settings`의 UPDATE에 WHERE가 없다.**
- 해당 코드는 `0014_relay_draw.sql:452-454`다. 16개 마이그레이션 전체를 검사한 결과, WHERE가 없는 UPDATE/DELETE는 이것 하나뿐이다 (스크립트로 확인).
- 다른 설정 함수는 모두 `where true`나 `where s.id`를 붙였다 (`0006:30`, `0007:57`, `0010:181`, `0011:14`).
- Supabase는 API로 들어온 요청에서 WHERE 없는 UPDATE를 막는다 (`pg_safeupdate`, SQLSTATE 21000 "UPDATE requires a WHERE clause").
- 테스트에서는 이 문제가 드러나지 않는다. 테스트는 PGlite(`tests/harness.ts`)에서 돌고, PGlite에는 이 차단 기능이 없다.
- 그리기 시간만의 문제가 아니라, 릴레이 설정의 모든 저장이 실패한다.

**오류 문구가 원인을 가린 이유:**
- `src/app/host/run.ts:21`은 `ERRORS`에 있는 코드만 우리말로 바꾼다. 나머지는 전부 "네트워크를 확인…"으로 바꾸고 로그도 남기지 않는다.

**제외된 원인:**
- 마이그레이션 미적용이 아니다. 0014가 없었다면 설정 폼 자체가 뜨지 않는다 (`RelayPanel.tsx:297`).
- RLS가 아니다. `security definer` 함수이고 `is_admin()`으로 권한을 확인한다.
- 입력 범위가 아니다. 범위를 벗어났다면 `INVALID_SETTINGS` 문구가 나왔을 것이다.

**부수 문제:**
- 클라이언트는 라운드 수만 정수인지 검사한다. 그리기 시간, 답 시간, 점수에 `7.5`를 넣으면 형식 오류(22P02)가 나는데, 이것도 "네트워크" 문구로 보인다.

**다른 게임 설정:** 줄다리기(`host_set_tug_metric`), 배점(`host_set_scoring`, 스탑워치 포함), 팀, 행사 정보, 응원 점수, 사운드는 모두 WHERE가 있다. 같은 버그는 없다. 다만 오류 문구가 원인을 가리는 문제는 똑같이 있다 (아래 3장).

**확인 방법:** 운영 사이트의 DevTools Network 탭에서 `rpc/host_rr_set_settings` 응답을 보면 code 21000이 나와야 한다. (SQL Editor에서는 postgres 권한으로 실행되므로 재현되지 않는다.)

---

## 2. 수정 계획

### DB: 새 마이그레이션 `supabase/migrations/0017_fix_1203.sql` 하나

기존 마이그레이션 파일은 고치지 않는다. 운영 DB에 이미 손으로 적용했기 때문이다.

1. `host_rr_set_settings`를 `create or replace`로 다시 만든다. UPDATE에 `where id`(rr_settings의 단일 행 키)만 추가한다.
2. `rr_assign`: `p_online`이 null이면 "접속 확인 없이 팀원 전체"를 대상으로 삼는다. 조건을 `where (p_online is null or p.id = any(p_online)) and team_of(...)`로 바꾼다. 2명 미만이면 지금처럼 `NOT_ENOUGH_PLAYERS`를 낸다.
3. `profiles.last_seen_at timestamptz`를 추가하고 `touch_seen()` RPC를 만든다.
   - `security definer`이고, `auth.uid()` 본인 행만 `now()`로 갱신한다.
   - 갱신 주기는 최대 30초에 한 번이다 (`where last_seen_at is null or last_seen_at < now() - interval '30 seconds'`).
4. `admin_users()`가 `last_seen_at`을 함께 돌려주게 한다. 반환 형식이 바뀌므로 0012처럼 `drop`한 뒤 `create`한다.
5. 권한: 새로 만든 함수에 `revoke all … from public, anon`, `grant execute … to authenticated`를 준다. 기존 패턴과 같다.

### 문제 1: 접속 현황

- **`src/hooks/usePresence.ts`**
  - **원인 A 수정:** `useOnlineUsers`를 `HostPanel`에서 한 번만 부르고, `OnlineSummary`와 `RelayPanel`에는 props로 넘긴다. 이 두 파일에서는 hook 호출을 지운다.
  - **재연결:** `CHANNEL_ERROR`, `TIMED_OUT`, `CLOSED`면 2초, 5초, 10초 간격으로 채널에 다시 들어간다. 화면이 다시 보이면(`visibilitychange`) 다시 track하고 `touch_seen`을 부른다.
  - **접속 알림:** `useTrackPresence`가 `SUBSCRIBED`일 때, 그리고 화면이 보이는 동안 60초마다 `touch_seen`을 부른다.
  - **연결 상태:** `useOnlineUsers`가 `{ online, connected }`를 돌려준다. `connected`가 false면 호스트 화면에 "접속 현황 연결이 끊겼습니다. 다시 연결 중…"을 띄운다.
- **`src/app/waiting/WaitingForTeam.tsx`**: `useTrackPresence(userId)`를 추가한다. 이제 미배정 참가자도 "접속 중"으로 센다. (`userId`는 `waiting/page.tsx`에서 넘긴다.)
- **`src/app/host/OnlineSummary.tsx`**: 세 줄로 나눠 보여 준다. 숫자는 모두 관리자를 뺀 값이다.
  - 가입자 N명
  - 현재 접속 M명
  - 팀 배정됨 K명 (미배정 J명)
  - 그 아래 팀별 "접속 / 배정" 수
- **`src/app/host/Roster.tsx`**: 참가자 행마다 접속 상태를 표시한다.
  - 접속 중: 초록 점 + "접속"
  - 끊김: 회색 빈 점 + "끊김 · 3분 전" (`last_seen_at`으로 계산; 기록이 없으면 "접속 기록 없음")
  - 점은 CSS 원(`size-2.5 rounded-full`)이고 이모지가 아니다. 이름이 길면 `truncate`한다 (팀 이름 10자 원칙 유지).
- **`src/app/host/RelayPanel.tsx`**: 접속 수 때문에 진행이 막히지 않게 한다.
  - `NOT_ENOUGH_PLAYERS`가 나면 경고 "접속 확인된 팀원이 2명 미만입니다"를 띄운다.
  - 그 아래에 "접속 확인 없이 팀원 전체로 진행" 버튼을 보여 준다. 누르면 `p_online: null`로 다시 호출한다.
  - 다시 추첨(redraw)에도 같은 처리를 한다.
- **`src/app/host/errors.ts`**: `NOT_ENOUGH_PLAYERS` 문구를 경고에 맞게 바꾼다.

### 문제 2: 가입자 삭제 (Server Action)

- **새 파일 `src/lib/supabase/admin.ts`**
  - `createClient(url, process.env.SUPABASE_SECRET_KEY)`로 서비스 롤 클라이언트를 만든다. 세션 저장은 끈다.
  - `NEXT_PUBLIC_`이 아닌 환경 변수는 Next가 클라이언트 번들에 넣지 않는다. 그래서 키가 노출되지 않는다.
  - 이 파일은 `"use server"` 액션 파일에서만 import한다. `server-only` 패키지는 설치되어 있지 않아서 추가하지 않는다. 대신 실행 시 `typeof window !== "undefined"`이면 throw하는 한 줄을 넣는다.
- **새 파일 `src/app/host/admin/actions.ts`** (`"use server"`, `src/app/admin/actions.ts` 패턴을 따른다)
  - **공통 확인:** 쿠키 세션 클라이언트로 `rpc("is_admin")`을 불러 호스트인지 다시 확인한다. 호스트가 아니면 즉시 거부한다.
  - **`deleteAllParticipants(word)`**
    1. 서버에서도 `word === "전체삭제"`인지 확인한다.
    2. 대상을 정한다. 호스트 세션으로 `admin_users`를 불러 `!is_admin`인 사람만 고른다. 호스트와 관리자는 절대 대상이 되지 않는다.
    3. 호스트 세션으로 `host_reset_all`을 실행한다. 게임 기록, 그림, 응원 점수, 줄다리기, 결과가 지워진다.
    4. 대상마다 `auth.admin.deleteUser(id)`를 부른다. 프로필, 팀 배정, 기록이 cascade로 함께 지워진다.
    5. 지운 수와 실패한 수를 돌려준다. 실패하면 `console.error`로 Vercel 로그에 남긴다.
  - **`deleteParticipant(userId)`**
    - 대상이 관리자이거나 진행 중(`phase === 'live'`)이면 거부한다.
    - `deleteUser`로 지운다. 이때 그 사람이 그린 릴레이 그림은 팀 라운드의 일부라서 남는다 (그린 사람 이름만 비워짐).
  - **남는 것:** 게임 설정, 팀 이름, 제시어, 행사 정보, `team_emails`, 관리자 계정.
- **`src/app/host/admin/AdminTab.tsx`**: "가입자 전체 삭제" 섹션을 추가한다. 기존 초기화 섹션 아래에 둔다.
  - 삭제될 인원 수를 표시한다 ("참가자 N명의 계정과 모든 기록이 삭제됩니다"). 페이지에서 `admin_users`로 센다.
  - "전체삭제"를 직접 입력해야 버튼이 켜진다.
  - 실행 전 `window.confirm`을 2번 띄운다. 기존 `resetAll` 패턴과 같다.
  - 색은 `text-danger`, `border-danger-line` 토큰을 쓴다.
- **`src/app/host/Roster.tsx`**: 행마다 "삭제" 버튼을 둔다. 확인창 1번 뒤 `deleteParticipant`를 부르고, 성공하면 목록을 다시 불러온다.
- **`.env.example`**: `SUPABASE_SECRET_KEY=`를 추가하고 "서버 전용, NEXT_PUBLIC_ 붙이지 말 것"이라고 주석을 단다. `scripts/seed-proverbs.ts`가 이미 같은 이름을 쓴다.
- **직접 해 주셔야 할 것:** Vercel의 Production 환경 변수에 `SUPABASE_SECRET_KEY`를 등록한다.

### 문제 3: 설정 저장, 그리고 오류 원인 표시

- DB 수정은 위 0017의 1번이다.
- **`src/app/host/RelayPanel.tsx:328`**: 그리기 시간, 답 시간, 점수에도 `Number.isInteger` 검사를 추가한다.
- **`src/app/host/errors.ts`에 `describeError(error)` 추가**
  - 먼저 기존 `ERRORS` 코드를 찾는다.
  - 없으면 Postgres/PostgREST 코드로 분류한다:

    | 코드 | 표시 문구 |
    |---|---|
    | `42501` | 권한 없음 |
    | `22P02`, `22003`, `23514` | 값 형식·범위 오류 |
    | `PGRST202`, `42883` | 서버에 이 기능이 없음 (마이그레이션 미적용) |
    | `21000` | 서버 함수 오류 (WHERE 누락) |
    | `TypeError` 또는 `Failed to fetch` | 네트워크 연결 문제 |

  - 그 밖의 오류는 "처리하지 못했습니다 (코드 XXX)"로 보여 준다. 우리말 분류 뒤에 항상 `(코드)`를 붙인다.
  - 빠진 코드 `INVALID_METRIC`, `INVALID_URL`, `INVALID_INFO`도 `ERRORS`에 추가한다. 이때 `INVALID_INFO`의 "0011 마이그레이션" 문구는 정리한다.
- **서버 로그**
  - **새 파일 `src/app/host/log-action.ts`** (`"use server"`): `logClientError(fn, code, message, details)`가 `console.error("[host-rpc]", …)`로 Vercel 함수 로그에 남긴다. 인자 값은 남기지 않는다. 함수 이름과 오류만 남긴다.
  - `describeError`를 쓰는 곳마다 이 로그를 함께 남긴다.
- **적용 위치:** `run.ts`(모든 호스트 RPC가 지나는 곳), `BonusPanel.tsx:39`, `EventInfoPanel.tsx:51`, `SoundPanel.tsx:29`, `RelayPanel.tsx:422,499`(단어 추가/삭제), `src/app/admin/actions.ts`(`teamRpc`, `resetGame`).
  - "0009/0007/0006 마이그레이션 확인" 같은 추측 문구는 실제 원인으로 바꾼다.

### 재발 방지 (작은 것만)

- **새 테스트 `tests/migrations.test.ts`:** 모든 마이그레이션에서 WHERE 없는 `update public.*`와 `delete from public.*`를 찾으면 실패한다. 0014의 원래 함수는 0017에서 대체되므로 그 위치 하나는 예외로 둔다.
- **`tests/relay.test.ts`:** `host_rr_set_settings` 뒤에 값이 실제로 바뀌는지, `rr_assign`에 `p_online = null`을 넣으면 팀원 전체가 대상이 되는지 확인을 추가한다.
- **`tests/`에 `touch_seen`과 `admin_users.last_seen_at` 테스트를 추가한다.** 기존 `tests/teams.test.ts` 패턴을 따른다.
- **`src/app/error.tsx`:** `useEffect`로 `console.error(error)`를 남기고, `error.digest`를 작게 표시한다 ("오류 코드 abc123"). Vercel 로그에서 찾을 수 있게 하기 위해서다.
- **`src/app/auth/callback/route.ts`:** `exchangeCodeForSession` 실패와 provider `error` 파라미터를 `console.error`로 남긴다.

### 추가하지 않는 것 (ponytail)

- 새 라이브러리를 넣지 않는다. 오류 추적 서비스, `server-only` 패키지, 아이콘 세트가 여기에 해당한다.
- 접속 이력 테이블을 따로 만들지 않는다. `profiles` 컬럼 하나로 충분하다.
- 단순화하지 않는 것: 서버 검증, 제시어 비공개, 서비스 롤 키를 서버에서만 쓰는 처리, 삭제 확인 절차.

---

## 3. 전체 검토에서 추가로 발견한 문제

**이번에 함께 고친다 (2장에 포함):**

| 심각도 | 문제 | 위치 |
|---|---|---|
| 높음 | 운영 DB에 어떤 마이그레이션이 적용됐는지 기록이 없다 (SQL Editor에 손으로 붙여 넣는 방식). 운영에서만 바꾼 값(`max_lag_ms` 5000)도 문서에만 있다. | `README.md:8,74`. 해결 방안은 4장의 추천 |
| 높음 | 오류 화면이 원인을 로그에 남기지 않는다. 모든 서버 페이지 오류가 같은 문구로 보인다. | `src/app/error.tsx` |
| 높음 | 로그인 콜백이 오류를 버린다. 리다이렉트 URL 불일치나 쿠키 유실이 모두 "로그인 실패"로만 보인다. | `auth/callback/route.ts:9-14` |
| 중간 | 단어 추가/삭제 오류가 전부 "입력 형식"이나 "이미 사용한 단어" 탓으로 표시된다. | `RelayPanel.tsx:422,499` |
| 중간 | 테스트 DB에 Supabase의 기본 권한(`grant all`)과 safeupdate가 없다. 그래서 이번 버그 같은 것을 못 잡는다. | `tests/harness.ts`. 이번에는 WHERE 검사 테스트로 보완 |

**나중에 고친다 (이번 범위 밖):**

| 심각도 | 문제 | 위치 |
|---|---|---|
| 중간 | 그림 저장(`rr_save_strokes`) 실패를 아무도 모른다 (결과를 확인하지 않는 호출). | `useRelay.ts:166` |
| 중간 | 권한 오류처럼 영구적인 오류도 3초마다 끝없이 재시도하고, "연결 불안정"이라고 표시한다. | `IndividualPlay.tsx:20`, `TugPlay.tsx:54`, `EventScreen.tsx:39` + `useEventState.ts:16` |
| 중간 | 기록 전송이 영구 오류(INVALID_TIME 등)에도 3번 재시도한 뒤 "네트워크" 문구를 띄운다. | `Stopwatch.tsx:149` |
| 중간 | 입장 상태를 읽지 못하면 입장을 "열림"으로 처리한다 (일부러 그렇게 만든 동작). RLS 실수가 생기면 행사가 조용히 열린다. | `proxy.ts:18-19` |
| 중간 | 리더보드 오류가 예전 방식으로 조용히 넘어가 권한 오류를 가린다. | `useLeaderboard.ts:33` |
| 낮음 | 서버 시계 오차를 구하지 못하면 조용히 0을 쓴다. 이때 기기 시계에 의존하게 된다. | `useServerOffset.ts:16` |
| 낮음 | 프로필 조회 오류를 무시한다. | `confirm-name/page.tsx:13` |
| 낮음 | `useTug`가 다시 연결될 때 상태를 다시 불러오지 않는다 (폴링으로 보완되고 있음). `useRelay`와 `useSoundSettings`는 화면 복귀 시 갱신하지 않는다. | `useTug.ts:59` 등 |
| 낮음 | 진행 화면의 관리자 계정이 릴레이에서 그리는 사람으로 뽑히면 제시어를 보게 된다 (주석으로 남아 있는 알려진 위험). | `RelayBoard.tsx:19` |

**문제 없음으로 확인:**
- 제시어는 판정 전에 정답자에게 전송되지 않는다 (`0016:35-92`, `relay.test.ts:118`).
- 스탑워치 시간과 도전 횟수, 줄다리기 탭 수 제한은 서버에서 검사한다.

---

## 4. claude-code-setup 추천 (적용은 승인한 것만)

| 종류 | 추천 | 이번 문제와의 관계 | 제안 |
|---|---|---|---|
| MCP | **Supabase MCP**: 이미 설치된 supabase 플러그인을 인증하고 운영 프로젝트를 읽기 전용으로 연결 | 운영 DB의 함수, 컬럼, 마이그레이션을 직접 조회해 로컬과 비교할 수 있다. 이번 버그도 바로 확인할 수 있었다. | **적용 권장** |
| 도구 | **Supabase CLI 마이그레이션 이력 도입**: `supabase link` 후 `supabase migration repair --status applied 0001…0016`, 이후로는 `supabase db push` | 손으로 붙여 넣는 방식을 없애고, 운영에 무엇이 적용됐는지 기록이 남는다. 드리프트를 막는 근본 해결책이다. | **적용 권장** (첫 설정만 같이 진행) |
| 훅 | **PreToolUse**: 기존 마이그레이션 파일(`0001~0016`) 수정을 막는다. 새 파일만 만들게 한다. | 운영에 이미 적용한 파일을 고쳐도 운영에는 반영되지 않는 실수를 막는다. | 적용 권장 |
| 훅 | **PostToolUse**: `supabase/migrations/*.sql`을 고치면 `vitest run tests/migrations.test.ts tests/relay.test.ts`를 실행한다. | WHERE 누락과 권한 회귀를 바로 잡는다. | 적용 권장 |
| 훅 | **PreToolUse**: `.env*` 파일 편집을 막는다. | 서비스 롤 키 보호 | 선택 |
| 스킬 | **`/predeploy`** (사용자만 실행): typecheck, lint, test를 돌리고, Supabase MCP로 운영 DB 마이그레이션 목록과 `supabase/migrations`를 비교하고, `vercel env ls`로 `SUPABASE_SECRET_KEY`가 있는지와 `NEXT_PUBLIC_`에 비밀 키가 없는지 확인한다. | 배포 전 마이그레이션 누락을 확인한다. | 적용 권장 |
| 서브에이전트 | **`db-reviewer`**: 새 마이그레이션의 RLS, grant/revoke, `security definer` + `search_path`, WHERE 누락을 검토한다. | RLS 권한 회귀를 막는다. | 선택 |
| 플러그인 | vercel 플러그인의 `/vercel:env`, `/vercel:status`가 이미 있다. | 환경 변수 확인용 | 추가 설치 불필요 |

---

## 5. unslop 점검 항목 분류

`plans/` 001~005는 커밋 `c73a4b6`에서 모두 반영했다. 이번에 할 일은 새로 만드는 화면이 같은 원칙을 지키게 하는 것이다.

| 항목 | 분류 | 이유 |
|---|---|---|
| 001 위험 색 토큰 | 이미 반영 → 이번에 **계속 적용** | 새 삭제 버튼과 경고에 `text-danger`, `border-danger-line`, `bg-danger-fill`을 쓴다. red-* 팔레트는 쓰지 않는다. |
| 002 눌림 0.96 | 이미 반영 → 이번에 **계속 적용** | 새 버튼은 `active:scale-96`을 쓴다. |
| 003 흐린 글자 대비 | 이미 반영 → 이번에 **계속 적용** | "끊김 · 3분 전" 같은 보조 글자는 `text-white/65` 이상으로 쓴다. `/30~40`은 쓰지 않는다. |
| 004 개발 메모 문구 | 이미 반영 → 이번에 **확대 적용** | errors.ts, BonusPanel, EventInfoPanel, SoundPanel의 "00XX 마이그레이션 확인" 문구도 같은 유형이라 실제 원인 표시로 바꾼다 (2장 문제 3). |
| 005 이모지 A안 | 이미 반영 → 이번에 **계속 적용** | 접속 상태는 이모지 대신 CSS 점과 글자로 표시한다 (결정함). |
| 축하 연출 이모지 (메달, 트로피 등) | **반영 안 함** | 행사 연출 콘텐츠로 두기로 이미 결정했다. |
| 화면 실제 확인 (Tailwind 토큰 생성, 빨강 색조 변화) | **이번에** | 6장 체크리스트에 포함한다. |
| 호스트 섹션 카드 구조 | **반영 안 함** | 섹션마다 저장 버튼이 있는 독립 폼이다. 기존 호스트 화면 구조를 유지한다. |
| `tabular-nums` | **반영 안 함** | 초시계, 점수 열에서 숫자가 흔들리지 않게 쓰는 것이다. 대시보드 FHD 원칙과도 맞다. |

---

## 6. 수정 후 직접 테스트할 체크리스트

**배포 전 (직접 해 주셔야 함)**
- [ ] Supabase SQL Editor에서 `0017_fix_1203.sql`을 실행한다.
- [ ] Vercel 환경 변수에 `SUPABASE_SECRET_KEY`를 등록한다 (Production, `NEXT_PUBLIC_` 아님). 등록 후 재배포한다.

**문제 3: 설정 저장**
- [ ] 게임 설정 > 릴레이에서 그리기 시간을 20으로 바꿔 저장한다. 저장되고 새로고침 뒤에도 유지되어야 한다.
- [ ] 그리기 시간에 `7.5`나 `100`을 넣는다. "값 범위" 문구가 나오고 저장되지 않아야 한다.
- [ ] 스탑워치 배점(공통), 줄다리기 기준, 팀 이름, 행사 정보, 사운드를 하나씩 저장해 본다. 모두 성공해야 한다.
- [ ] 일부러 실패시켜 본다 (예: 호스트가 아닌 계정으로 시도). "권한 없음 (코드 …)"이 보이고, Vercel 로그에 `[host-rpc]`가 남아야 한다.

**문제 1: 접속 현황 (휴대폰 3대 이상 + 호스트 노트북)**
- [ ] 참가자 3명이 로그인한다 (2명 팀 배정, 1명 미배정). 호스트 화면에 "가입자 3 / 접속 3 / 팀 배정됨 2 (미배정 1)"이 보여야 한다.
- [ ] 호스트가 리더보드를 열어도 접속 수가 늘지 않아야 한다.
- [ ] 릴레이 스테이지에서 접속 현황 카드와 릴레이 패널의 접속 수가 같아야 한다 (원인 A 확인).
- [ ] 휴대폰 1대의 화면을 끈다. 1분 안에 "끊김 · N분 전"이 되어야 한다. 다시 켜면 몇 초 안에 "접속"으로 돌아와야 한다.
- [ ] 새로고침과 여러 탭: 1명으로 유지되어야 한다.
- [ ] 접속자가 1명뿐인 팀으로 릴레이를 시작한다. 경고와 "팀원 전체로 진행" 버튼이 보이고, 누르면 진행되어야 한다.
- [ ] 호스트 노트북의 와이파이를 잠깐 끈다. "연결이 끊겼습니다"가 보이고, 와이파이를 다시 켜면 자동으로 복구되어야 한다.

**문제 2: 삭제 (리허설 데이터로)**
- [ ] 관리 탭에 "삭제될 참가자 N명"이 보여야 한다. 이 수는 호스트를 뺀 가입자 수와 같아야 한다.
- [ ] "전체삭제"를 입력하기 전에는 버튼이 꺼져 있어야 한다. 입력하면 확인창 2번 뒤에 실행되어야 한다.
- [ ] 실행 후 확인할 것:
  - Supabase Auth 사용자 목록에 호스트와 관리자만 남는다.
  - 리더보드와 대시보드가 비어 있다.
  - 게임 설정, 팀 이름, 제시어, 행사 정보, 이메일 사전 배정은 그대로다.
- [ ] 삭제된 참가자 휴대폰은 다시 로그인해야 하고, 새 가입자로 처리되어야 한다.
- [ ] 팀 배정 탭에서 개별 삭제가 되어야 한다. 게임 진행 중에는 거부되어야 한다.
- [ ] 브라우저 DevTools의 Sources/Network에서 `SUPABASE_SECRET_KEY` 값이나 `sb_secret_`이 보이지 않아야 한다.

**unslop 화면 확인**
- [ ] 새 삭제 버튼과 경고의 빨강이 기존 화면과 같은 색조여야 한다 (`danger` 토큰이 생성됐는지 포함).
- [ ] 이름이 긴 참가자 행에서 이름이 말줄임되고, 팀 이름(10자)과 상태 점이 겹치지 않아야 한다.

**자동 검사 (내가 실행)**
- [ ] `npm run typecheck`, `npm run lint`, `npm test`를 실행한다. 새로 추가한 WHERE 누락 테스트, relay 테스트, `touch_seen` 테스트를 포함한다.
