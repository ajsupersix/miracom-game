# 미라콤아이앤씨 People팀 2026 송년회 미니게임

Next.js(App Router) + Supabase + Tailwind. 화면: `/`(게임), `/leaderboard`(모바일 순위), `/dashboard`(프로젝터용 16:9).

## 1. Supabase 설정

1. [supabase.com](https://supabase.com)에서 프로젝트를 만듭니다. 행사장과 가까운 리전(Seoul)을 권장합니다.
2. **SQL Editor**에 `supabase/migrations/0001_init.sql` 전체를 붙여 넣고 **한 번** 실행합니다. 이어서 `0002_admin.sql`도 같은 방법으로 실행합니다.
3. **Project Settings → API Keys**에서 Project URL과 publishable key를 확인합니다.
4. `.env.example`을 `.env.local`로 복사해 두 값을 넣습니다. secret(service role) 키는 필요 없으니 넣지 마세요.

## 2. Google 로그인 설정

1. [Google Cloud Console](https://console.cloud.google.com)에서 **Google Auth Platform**을 설정합니다. 대상은 **외부(External)** 이며, 게시 상태를 **프로덕션**으로 바꿉니다. (테스트 상태에서는 등록한 사용자만 로그인됩니다.)
2. **클라이언트 만들기 → 웹 애플리케이션**
   - 승인된 리디렉션 URI: `https://<프로젝트>.supabase.co/auth/v1/callback`
3. Supabase **Authentication → Sign In / Providers → Google**에 클라이언트 ID와 비밀번호를 입력합니다.
4. Supabase **Authentication → URL Configuration**
   - Site URL: 배포 주소 (예: `https://xxx.vercel.app`)
   - Redirect URLs: `http://localhost:3000/**`, `https://xxx.vercel.app/**`

## 3. 실행과 배포

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # DB 규칙 + 화면 로직 테스트
npm run lint
npm run typecheck
npm run build
```

Vercel: 저장소를 가져오기(또는 `npx vercel`) → 환경 변수 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` 등록 → 배포 → 2-4의 URL을 배포 주소로 갱신합니다.

## 4. 행사 전 점검

- [ ] 실제 휴대폰(사내 Wi-Fi, LTE)으로 로그인 → 이름 확인 → 3회 플레이
- [ ] 두 기기에서 플레이할 때 리더보드·대시보드가 바로 바뀌는지 확인 (15초 이상 걸리면 Realtime 연결 확인)
- [ ] 예상 인원이 Supabase 요금제의 **Realtime 동시 접속 한도** 안인지 확인
- [ ] 무료 프로젝트는 오래 쓰지 않으면 일시 중지되므로 당일 아침에 접속 확인
- [ ] 지연 분포 확인(아래 SQL) 후 필요하면 허용치 조정
- [ ] 테스트 기록 삭제

## 5. 운영 SQL (Supabase SQL Editor)

```sql
-- 게임 닫기 / 열기 (설치 직후에는 열려 있습니다)
update games set is_open = false where id = 'stopwatch-777';
update games set is_open = true  where id = 'stopwatch-777';

-- 지연 분포: 서버 시간 - 기기 시간 (ms)
select status, count(*), min(server_elapsed_ms - client_elapsed_ms),
       percentile_cont(0.95) within group (order by server_elapsed_ms - client_elapsed_ms) as p95,
       max(server_elapsed_ms - client_elapsed_ms)
from attempts where stopped_at is not null group by status;

-- 허용 지연 조정 (기본 800ms)
update games set config = jsonb_set(config, '{max_lag_ms}', '1200') where id = 'stopwatch-777';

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

1. `supabase/migrations/0002_admin.sql` 전체를 SQL Editor에서 **한 번** 실행합니다.
2. 관리자 계정으로 앱에 한 번 로그인한 뒤, 아래 SQL로 관리자를 등록합니다.

```sql
insert into admins select id from auth.users where email = '관리자@gmail.com';
```

관리자 해제: `delete from admins where user_id = (select id from auth.users where email = '관리자@gmail.com');`

## 6. 기록 판정과 한계

- **시작 버튼을 누르는 순간** 서버가 1회를 차감합니다. 새로고침이나 여러 탭으로 늘릴 수 없고, 중단한 도전은 돌려주지 않습니다.
- 공식 기록은 기기에서 잰 값(0.01초 미만 버림)입니다. 서버가 잰 시간과의 차이가 `-100ms ~ +800ms`를 벗어나거나 60초를 넘으면 무효입니다.
- 개발 지식이 있는 사람은 이 허용 범위 안에서 값을 조작할 수 있습니다. 상품이 걸린 순위는 위의 SQL로 확인하세요.
- 모든 Google 계정이 로그인할 수 있어, 여러 계정으로 추가 도전하거나 외부인이 참여할 수 있습니다. 행사 시간에만 게임을 여세요.

## 7. 게임 추가

1. `games` 테이블에 행을 추가합니다. (`max_attempts` 등 설정 포함)
2. `src/games/<id>/`에 플레이 컴포넌트를 만들고 `src/games/registry.ts`에 등록합니다.
3. 현재 `start_attempt`/`stop_attempt`는 **목표 시간에 가까울수록 이기는 시간 게임**용입니다. 판정 방식이 다르면 새 마이그레이션에 전용 함수를 추가하고, `scores.rank_value`(작을수록 상위)에 맞춰 저장하세요.

색상은 `src/app/globals.css`의 `@theme`에서, 로고는 `public/logo.png`에서 바꿉니다.
