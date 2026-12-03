# 오프라인 게임 계획

2026-12-03 승인, 같은 날 적용. 순서 바꾸기는 다시 번호를 매기는 대신 이웃한 게임과 sort_order를 맞바꾸는 방식으로 구현했다.

## Context

미니게임(7.77 스탑워치 → 줄다리기 → 릴레이 그림 퀴즈)이 끝난 뒤 현장에서 오프라인 게임(몸으로 말해요, 노래 맞히기 등)을 진행한다. 호스트가 점수를 입력하면 팀 종합 점수, 대시보드, 리더보드, 참가자 화면에 반영되어야 한다. 최종 결과는 호스트가 [최종 결과 발표]를 누를 때만 공개한다.

이미 정한 결정:
- [점수 가리기]를 켜면 서버가 호스트에게만 점수 숫자를 보낸다. 대시보드에는 순위만 보이고, 리더보드 팀 종합의 누적 합계와 오프라인 게임 점수는 "???"로 보인다. 결과가 공개된 미니게임 점수와 응원 점수는 그대로 보인다.
- 사용자가 Claude Code 밖에서 고친 `Dashboard.tsx`(대기 화면은 현수막만), `RelayBoard.tsx`(룰렛 뒤 순서 표시), `public/sounds/`는 유지한다. 이번 작업에서 `Dashboard.tsx`를 고칠 때도 대기 화면 동작은 건드리지 않는다.

---

## 1. 데이터: `supabase/migrations/0020_offline_games.sql`

### 오프라인 게임은 스테이지 하나씩
- `offline_games` (id uuid, title ≤20자, description ≤60자, created_at)
- `stages.kind`에 `'offline'`을 추가하고, `stages.offline_game_id`(on delete cascade)를 둔다. 오프라인 게임마다 스테이지 행이 하나씩 있다. 그래서 기존 [이전/다음 스테이지]와 스테이지 순서 표시가 그대로 동작한다.
- 순서는 `relay-draw`(35) 뒤, `final` 앞이다. `final`의 sort_order를 1000으로 옮기고, 오프라인 스테이지는 100, 110, …으로 매긴다. 순서를 바꿀 때 함수 안에서 다시 번호를 매긴다(unique 충돌을 피하려고 음수를 거쳐 갱신한다).
- 현재 진행 중인 스테이지의 게임은 삭제할 수 없다. 확정 점수가 있는 게임도 삭제할 수 없다. 이때 "점수를 먼저 취소하세요"를 보여 준다.

### 점수
- `offline_scores` (offline_game_id, team, place null 가능, points, entered_at, updated_at). PK는 (게임, 팀)이고, 현재 확정 점수만 둔다.
- `offline_score_log` (id, offline_game_id, action `confirm|edit|cancel`, method `rank|direct`, entries jsonb `[{team, place, points}]`, actor, created_at). 수정 이력용이며 지우지 않는다(전체 초기화 때만 지운다).
- 두 테이블 모두 일반 사용자는 직접 조회할 수 없다. Realtime으로 점수가 새지 않게 하려는 것이다. 조회는 아래 RPC로만 한다.
- 순위별 점수는 `event_settings.offline_placement_points int[]`이고, 기본값은 `{80,60,45,25}`다.

### 행사 상태
- `event_state.scores_hidden boolean default false`를 추가한다.
- 최종 결과 공개 시점은 기존 `stage_runs`를 재사용한다. final 스테이지의 `revealed_at`이 있으면 공개된 것이다.

### 함수 (모두 `is_admin()` 확인, 바뀌면 `event_state.version + 1`)
대시보드, 리더보드, 참가자 화면은 이미 version 변화를 Realtime으로 따라가므로 새 구독이 필요 없다.

| 함수 | 내용 |
|---|---|
| `host_offline_add(title, description)` | 게임과 스테이지 행을 만든다 |
| `host_offline_update(id, title, description)` | 이름과 설명을 바꾸고 스테이지 title을 같이 바꾼다 |
| `host_offline_delete(id)` | 위 조건을 확인한 뒤 삭제한다 |
| `host_offline_move(id, dir)` | 위·아래로 옮기고 번호를 다시 매긴다 |
| `host_offline_set_scores(id, entries, method)` | 4팀 점수를 통째로 저장한다. 처음이면 confirm, 이미 있으면 edit으로 로그를 남긴다. 팀, 순위 1~4, 점수 −999~999를 검사한다 |
| `host_offline_cancel(id)` | 확정 점수를 지우고 cancel 로그를 남긴다 |
| `host_set_offline_points(int[])` | 순위별 점수 설정 |
| `host_set_scores_hidden(bool)` | 점수 가리기 켜기·끄기 |
| `host_offline_log(id)` | 호스트용 수정 이력 |
| `get_offline_scores()` | 확정된 게임 × 팀의 순위와 점수를 돌려준다. 가린 상태에서 호스트가 아니면 점수와 순위는 null이다 |

### 기존 함수 수정
- `get_team_scores()`는 drop 후 다시 만들고, `place` 열을 추가한다. 종합 점수 = 미니게임 + 오프라인 + 응원이다. 가린 상태에서 호스트가 아니면 `points`는 null이고 `place`만 돌려준다(동순위 허용, `rank()`). 반환 순서는 지금처럼 팀 표시 순서다.
- `get_event_state()`는 drop 후 다시 만들고, `scores_hidden`을 추가한다. `next_title`은 지금처럼 `kind='game'`만 본다.
- `host_action('reveal')`은 final 스테이지에서도 허용한다. 이때 `stage_runs`에 공개 기록을 넣고 `scores_hidden`을 false로 바꾼다. `start`와 `end`는 지금처럼 `kind='game'`일 때만 허용한다.
- `on_event_reset()`은 기존 삭제에 더해 `offline_scores`와 `offline_score_log`를 지우고 `scores_hidden`을 false로 되돌린다. `offline_games`와 스테이지 행은 유지한다. `host_reset_all`이 이미 `stage_runs`를 지우므로 최종 공개도 함께 초기화된다.

### 운영 DB 적용 방법
기존 방식과 같다.
1. Supabase 대시보드 → SQL Editor에서 `0020_offline_games.sql` 전체를 붙여 넣고 한 번 실행한다.
2. 그다음 앱을 배포한다(`git push` → Vercel).

마이그레이션은 기존 앱과 호환된다. 열이 추가될 뿐이고, 이전 앱은 새 열을 무시한다. 그래서 순서는 마이그레이션을 먼저, 배포를 나중에 한다.

---

## 2. 호스트 화면

### `/host/games`: 탭 "오프라인 게임" (새 파일 `src/app/host/OfflineGamesSettings.tsx`)
- 목록: 순서 번호, 이름, 설명, [▲][▼], [수정], [삭제]. 아래에 추가 폼(이름, 짧은 설명)이 있다.
- 순위별 점수 설정: 1~4위 숫자 4칸과 [저장]. 패턴은 `ScoringSettings.tsx`를 따른다.
- 호출은 기존 `useHostRun().run`을 쓴다. 저장한 뒤 `router.refresh()`로 스테이지 목록을 다시 읽는다.

### `/host` 진행 화면 (새 파일 `src/app/host/OfflineScorePanel.tsx`, `HostPanel.tsx`에서 `state.kind === "offline"`일 때 가운데 열에 표시)
- 방식 탭: [순위 입력] / [직접 입력]
  - 순위 입력: 팀마다 1·2·3·4위 버튼이 있고 동순위를 허용한다. 점수는 설정값에서 자동으로 계산해 옆에 보여 준다.
  - 직접 입력: 팀마다 [−5] 숫자 입력 [+5]. 순위는 null이다.
- [점수 확정]을 누르면 `window.confirm("몸으로 말해요: 1팀 80, 2팀 60, … 반영할까요?")`가 뜬다. 확인하면 `host_offline_set_scores`를 호출한다.
- 확정 점수가 있으면 표로 보여 준다. [수정]은 폼에 현재 값을 채우고, 확정할 때 edit으로 기록된다. [취소]는 확인창을 띄운 뒤 `host_offline_cancel`을 호출한다.
- 수정 이력은 `<details>`로 접어 둔다. 시각, 동작, 팀별 점수를 보여 준다.
- 왼쪽 열에는 [점수 가리기] 스위치를 둔다. 입장 토글과 같은 모양이고, 모든 스테이지에서 보인다.
- 기존 [결과 공개] 버튼은 final 스테이지에서 [최종 결과 발표]로 바뀌고, 확인창을 띄운다.
- 응원 점수(`BonusPanel`)는 그대로 둔다.

---

## 3. 대시보드

### 새 파일 `src/app/dashboard/OfflineBoard.tsx` (`Dashboard.tsx`의 `Stage`에서 `kind === "offline"`일 때)
- 상단: 게임 이름을 크게(96px, 긴 이름은 기존 `headlineSize`로 줄인다) 쓰고, 옆에 "중간 집계" 라벨을 둔다(흰 테두리 알약, 금색을 쓰지 않는다).
- 가운데: 4팀이 가로 4열로 나란히 선다. 순위 순서로 배치하고, 순위가 바뀌면 `motion` `layout`으로 자리를 옮긴다. 순위 숫자는 "1위"처럼 글자로 쓴다. 메달 이모지, 왕관, 금색 강조, 색종이, 팡파르는 쓰지 않는다. 그래서 `FinalBoard`와 구분된다. 누적 점수는 `CountUp`(이미 있음)으로 크게 보여 준다.
- 점수가 확정되면 version이 바뀌고, `useTeamScores`가 다시 읽는다. 이전 값과 비교해 팀별 차이 "+80"이 카드 위로 떠오른다. `ScoreSide`의 `BonusDelta`와 같은 모양이다. 효과음은 기존 `playSfx("bonus")`를 한 번 낸다. 새 음원은 필요 없다.
- 가린 상태에서는 숫자 대신 "???"를 보여 주고, 증감 표시와 효과음은 없다. 순위와 자리 이동은 보인다.
- 오프라인 스테이지에서는 오른쪽 `ScoreSide`를 숨긴다. 본 화면이 점수판이라 중복되기 때문이다(`final` 처리와 같은 방식).
- 다른 스테이지에서 가린 상태일 때는 `ScoreSide`의 숫자도 "???"로 보인다.
- 1920×1080, 여백 px-20 py-14, 글자 24px 이상, 팀 이름은 기존 `TeamName`(10자 자동 축소)을 지킨다.

### 최종 결과
- final 스테이지에서 공개 전에는 `Message label="최종 결과" title="곧 발표합니다"`를 보여 주고 드럼롤을 낸다. 공개하면 기존 `FinalBoard`와 팡파르가 나온다.
- `useSounds.ts`의 final 드럼롤 타이머는 "final에 들어온 순간" 대신 "final이 공개된 순간"에 시작한다. 오프라인 스테이지 BGM은 `bgm-lobby`다.

---

## 4. 참가자 화면 (`src/app/EventScreen.tsx`)
- `kind === "offline"`: `Notice title="오프라인 게임 진행 중: ○○"`에 우리 팀의 현재 중간 순위("우리 팀 2위 · 중간 집계")를 보여 준다. 가린 상태면 순위 줄을 빼고 "점수는 최종 발표 때 공개됩니다"를 보여 준다.
- final에서 공개 전에는 "최종 결과 발표를 기다리는 중"을 보여 주고, 공개 후에는 기존 `Final`을 보여 준다.

## 5. 리더보드 (`TeamSummary.tsx`, `LeaderboardView.tsx`)
- 새 훅 `useOfflineScores(version)`가 `get_offline_scores`를 부른다.
- 팀 종합 표의 행 순서: 공개된 미니게임 → 확정된 오프라인 게임(스테이지 순서, 이름 앞에 "오프라인" 작은 라벨) → 구분선 → 응원 점수 → 누적 합계.
- 가린 상태에서는 오프라인 게임 칸과 누적 합계가 "???"로 보이고, 위쪽 `TeamScores` 카드에도 "최종 발표 때 공개"를 보여 준다.

## 6. 타입과 공용 코드
- `types.ts`: `EventState.kind`에 `"offline"`, `scores_hidden`. `TeamScore.points: number | null`과 `place`. `OfflineGame`, `OfflineScore`, `ScoringSettings.offline_placement_points`.
- `rankTeams`(`lib/teams.ts`)는 서버 `place`가 있으면 그대로 쓴다. 가린 상태에서도 순위가 맞게 나온다.
- 순위 → 점수 계산은 `src/lib/offline.ts`에 둔다. 동순위 규칙은 `[1,1,3,4]`이고, 같은 순위면 같은 점수다. 다음 순위는 건너뛴다(1위가 둘이면 다음은 3위 45점). 단위 테스트를 추가한다.

## 7. 검증
1. `tests/offline.test.ts` (PGlite, 기존 하네스)
   - 게임 2개를 추가한다. 스테이지가 relay 뒤, final 앞에 순서대로 생기는지 확인한다. 순서 바꾸기, 이름 수정, 삭제 조건도 확인한다.
   - 게임 1: 순위 입력(동순위 포함) → 확정 → 종합 점수 반영. 수정 → 로그 2건(confirm, edit). 취소 → 점수 0, 로그 3건.
   - 게임 2: 직접 입력 → 종합 = 미니게임 + 오프라인 + 응원.
   - 가리기를 켜면 참가자의 `get_team_scores`, `get_offline_scores` 점수가 null이고 place만 온다. 호스트는 숫자를 본다. 최종 발표를 하면 자동으로 해제된다.
   - 전체 초기화: 점수와 로그가 비고, 게임 목록과 스테이지는 남는다.
   - 관리자가 아니면 모든 host_offline_* 함수가 `NOT_ADMIN`이다.
2. `npm test`, `npm run typecheck`, `npm run lint`
3. 화면 확인: 마이그레이션을 적용한 DB가 필요하다. 사용자가 개발용 DB에 0020을 적용하면, `npm run dev`로 호스트, 대시보드, 리더보드, 참가자 화면을 열고 위 1번 시나리오를 눌러 본다. 결과(점수 표와 스크린샷)를 보고한다. 운영 DB에는 Claude가 직접 적용하지 않는다.

## 이번에 하지 않는 것
- 오프라인 게임별 다른 팀 수(4팀 고정 기준), 순위별 점수의 게임별 개별 설정
- 점수 가리기 중 응원 점수 오버레이 숨기기(응원 점수는 별개로 계속 보인다)
