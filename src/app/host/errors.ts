import { logClientError } from "./log-action";

export const ERRORS: Record<string, string> = {
  NOT_ADMIN: "관리자 권한이 없습니다.",
  INVALID_INFO: "입력 값을 확인해 주세요.",
  INVALID_URL: "지도 링크는 https:// 로 시작해야 합니다.",
  INVALID_METRIC: "줄다리기 승부 기준을 다시 선택해 주세요.",
  STALE_STATE: "이미 처리됐거나 다른 화면에서 상태가 바뀌었습니다. 화면을 확인해 주세요.",
  STAGE_LIVE: "게임 진행 중에는 할 수 없습니다. 먼저 게임을 종료해 주세요.",
  INVALID_NAME: "팀명은 1~10자로 입력해 주세요.",
  DUPLICATE_NAME: "같은 이름의 팀이 있습니다. 팀마다 다른 이름을 써 주세요.",
  INVALID_TEAM: "팀을 확인해 주세요. 네 자리에 서로 다른 팀이 들어가야 합니다.",
  INVALID_POINTS: "점수를 확인해 주세요.",
  BRACKET_REQUIRED: "토너먼트 대진을 먼저 정해 주세요. (랜덤 추첨 또는 직접 정하기)",
  MATCH_NOT_READY: "먼저 「다음 경기 준비」를 눌러 주세요.",
  MATCH_NOT_DONE: "지금 경기가 아직 끝나지 않았습니다. 경기를 시작하거나 「이 경기 다시 하기」를 눌러 주세요.",
  WAITING_SEMIFINAL: "준결승이 끝나야 다음 경기 대진이 정해집니다.",
  LATER_MATCH_PLAYED: "이 결과로 정해진 다음 경기를 이미 진행했습니다. 그 경기를 먼저 다시 하거나 토너먼트를 초기화하세요.",
  MATCH_NOT_STARTED: "아직 시작하지 않은 경기입니다.",
  NOT_TUG_STAGE: "줄다리기 스테이지로 이동한 뒤에 눌러 주세요.",
  NO_MATCH: "경기를 찾을 수 없습니다. 화면을 새로고침해 주세요.",
  TOURNAMENT_DONE: "모든 경기가 끝났습니다. 처음부터 다시 하려면 토너먼트를 초기화하세요.",
  BRACKET_LOCKED: "경기가 시작된 뒤에는 대진을 바꿀 수 없습니다.",
  TEAM_COUNT: "토너먼트는 팀이 4개일 때만 진행할 수 있습니다.",
  INVALID_CAPACITY: "정원은 1~100명으로 입력해 주세요.",
  NO_STAGE: "더 이동할 스테이지가 없습니다.",
  NO_WINNER: "승리 팀이 없습니다. 게임을 다시 시작하거나 승리 팀을 선택해 주세요.",
  STILL_SUBMITTING: "제출 중인 기록이 있습니다. 15초 뒤에 다시 눌러 주세요.",
  STAGE_NOT_LIVE: "릴레이 그림 퀴즈를 먼저 '게임 시작'해 주세요.",
  ROUND_ACTIVE: "진행 중인 라운드가 있습니다. 판정하거나 건너뛰기를 눌러 주세요.",
  TEAM_FINISHED: "이 팀은 정해진 라운드를 모두 마쳤습니다.",
  NOT_ENOUGH_PLAYERS: "접속이 확인된 팀원이 2명 미만입니다. (정답자 1명 + 그리는 사람 1명 이상 필요)",
  NO_WORD: "뽑을 수 있는 단어가 없습니다. 단어를 더 등록해 주세요.",
  INVALID_ACTION: "지금은 할 수 없는 동작입니다. 화면을 확인해 주세요.",
  INVALID_WORDS: "단어를 확인해 주세요. (1~40자, 난이도 선택)",
  WORD_IN_USE: "이미 사용한 단어는 지울 수 없습니다.",
  INVALID_OFFLINE_GAME: "게임 이름은 1~20자, 설명은 60자 이내로 입력해 주세요.",
  NO_OFFLINE_GAME: "오프라인 게임을 찾을 수 없습니다. 화면을 새로고침해 주세요.",
  OFFLINE_CURRENT: "지금 진행 중인 스테이지의 게임은 지울 수 없습니다. 다른 스테이지로 옮긴 뒤 지워 주세요.",
  OFFLINE_HAS_SCORES: "확정한 점수가 있는 게임은 지울 수 없습니다. 진행 탭에서 점수를 먼저 취소해 주세요.",
  NO_SCORES: "취소할 점수가 없습니다.",
  INVALID_SETTINGS: "설정 값 범위를 확인해 주세요. (시간 3~60초, 라운드 1~10, 점수 0~1000)",
};

/** Postgres/PostgREST 오류 코드별 원인. 앱 코드(ERRORS)에 없을 때 쓴다. */
const DB_ERRORS: Record<string, string> = {
  "42501": "권한이 없습니다",
  "22P02": "값의 형식이 맞지 않습니다",
  "22003": "값이 허용 범위를 벗어났습니다",
  "23514": "값이 허용 범위를 벗어났습니다",
  PGRST202: "서버에 이 기능이 없습니다. 마이그레이션 적용 여부를 확인해 주세요",
  "42883": "서버에 이 기능이 없습니다. 마이그레이션 적용 여부를 확인해 주세요",
  "21000": "서버 함수 오류입니다",
};

type DbError = { message: string; code?: string };

/** 오류를 호스트가 읽을 수 있는 문구로 바꾼다. 앱 코드가 아니면 원인 분류 뒤에 실제 코드를 붙인다. */
export function describeError(error: DbError, extra: Record<string, string> = {}) {
  const known = { ...ERRORS, ...extra };
  const app = Object.keys(known).find((c) => error.message.includes(c));
  if (app) return known[app];
  if (!error.code && /fetch|network|Load failed/i.test(error.message)) {
    return "서버에 연결하지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.";
  }
  const cause = (error.code && DB_ERRORS[error.code]) || "처리하지 못했습니다";
  return `${cause}. (코드 ${error.code || "없음"})`;
}

/** 화면에 보일 문구를 돌려주고, 상세 내용은 서버 로그에 남긴다. */
export function reportError(fn: string, error: DbError & { details?: string; hint?: string }, extra?: Record<string, string>) {
  void logClientError(fn, {
    message: error.message,
    code: error.code,
    details: error.details,
    hint: error.hint,
  }).catch(() => {});
  return describeError(error, extra);
}
