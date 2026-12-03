/** 순위 기준: 목표와의 차이가 작은 순 / 탭 수가 많은 순 / 기록이 짧은 순 */
export type RankBy = "closest_to_target" | "most_taps" | "shortest_time";

export type Game = {
  id: string;
  title: string;
  description: string;
  max_attempts: number;
  target_value: number;
  config: GameConfig;
  mode: "individual" | "team";
  /** 0008 마이그레이션 전에는 없을 수 있다. */
  rank_by?: RankBy;
};

export type GameConfig = {
  blind_after_ms?: number;
  /** 팀전을 앱에서 진행하는 방식 */
  engine?: "tug" | "relay";
  win_metric?: WinMetric;
};

export type Attempt = {
  id: string;
  attempt_no: number;
  result_value: number | null;
  status: "running" | "valid" | "rejected" | "abandoned";
};

export type LeaderboardRow = {
  rank: number;
  user_id: string;
  display_name: string;
  result_value: number;
  rank_value: number;
  /** 기록을 낸 시점의 팀. 0008 마이그레이션 전에는 없다. */
  team?: Team | null;
};

export type Participant = {
  user_id: string;
  display_name: string;
  attempts_used: number;
  exhausted: boolean;
};

/** 팀 id. teams 테이블의 id이며 팀 수와 이름·색은 DB 설정이다. */
export type Team = string;

export type Phase = "ready" | "live" | "ended";

/** get_event_state() 결과 */
export type EventState = {
  stage_id: string;
  kind: "lobby" | "game" | "offline" | "final";
  game_id: string | null;
  title: string;
  phase: Phase;
  revealed: boolean;
  winner_team: Team | null;
  next_title: string | null;
  version: number;
  reset_no: number;
  /** 점수 가리기. 켜져 있으면 사회자가 아닌 사용자는 팀 순위만 받는다. (0020 이전 DB에는 없다) */
  scores_hidden?: boolean;
};

/** points는 점수 가리기 중이면 null이다. place는 서버가 매긴 순위(동점은 같은 순위, 0020 이전 DB에는 없다). */
export type TeamScore = { team: Team; points: number | null; place?: number };

export type MatchSlot = "sf1" | "sf2" | "third" | "final";

/** get_tug_bracket()의 경기 하나. 3·4위전과 결승의 팀은 준결승이 끝나야 채워진다. */
export type TugMatch = {
  slot: MatchSlot;
  ord: number;
  team_a: Team | null;
  team_b: Team | null;
  /** 대기 → 준비 → 진행 중 → 종료. 준비·진행 중인 경기는 한 번에 하나다. */
  status: "pending" | "ready" | "running" | "done";
  winner_team: Team | null;
  loser_team: Team | null;
  /** 동점이라 다시 해야 한다 (0018 이전 DB에는 없다) */
  rematch?: boolean;
};

/** get_tug_bracket() 결과. draw_no는 대진을 정할 때마다 늘고, via_draw면 무작위 추첨이다. */
export type TugBracket = {
  draw_no: number;
  via_draw: boolean;
  matches: TugMatch[];
  placements: { place: number; team: Team }[];
};

export type WinMetric = "average" | "total";

/** tug_state() 결과 */
export type TugState = {
  round_id: string;
  starts_at: string;
  ends_at: string;
  duration_s: number;
  max_taps_per_sec: number;
  win_metric: WinMetric;
  status: "running" | "done";
  winner_team: Team | null;
  my_buckets: number[] | null;
} & TugTotals;

/** a는 그 경기의 왼쪽 팀(team_a), b는 오른쪽 팀(team_b) */
export type TugTotals = {
  round_id: string;
  match_slot: MatchSlot | null;
  team_a: Team;
  team_b: Team;
  a_taps: number;
  a_players: number;
  b_taps: number;
  b_players: number;
};

/** sound_settings 행. 대시보드 사운드를 사회자가 조절한다. */
export type SoundSettings = { volume: number; muted: boolean; bgm_off: boolean };

/** get_tug_results()의 한 판 */
export type TugRoundResult = TugTotals & {
  no: number;
  status: "running" | "done";
  win_metric: WinMetric;
  winner_team: Team | null;
};

/** get_tug_results() 결과. winner_team은 공개한 뒤에만 있다. */
export type TugResults = { winner_team: Team | null; bracket: TugBracket; rounds: TugRoundResult[] };

/** get_team_game_scores() 결과: 공개한 게임의 팀별 획득 점수 */
export type TeamGameScore = { game_id: string; team: Team; points: number };

/** team_bonus 행: 사회자가 준 응원(보너스) 점수. 취소하면 cancelled_at이 채워진다. */
export type TeamBonus = {
  id: string;
  team: Team;
  points: number;
  reason: string;
  created_at: string;
  cancelled_at: string | null;
};

/** get_teams() 결과 */
export type TeamInfo = {
  team: Team;
  name: string;
  capacity: number;
  members: number;
  updated_at: string;
  color: string;
  sort_order: number;
};

/** event_settings 행: 배점 설정 */
export type ScoringSettings = { tug_placement_points: number[]; individual_top_points: number | null };

// ── 오프라인 게임 ────────────────────────────────────────────

export type OfflineGame = { id: string; title: string; description: string };

/** get_offline_scores()의 한 행. 점수 가리기 중이면 place와 points가 null이다. */
export type OfflineScore = { offline_game_id: string; team: Team; place: number | null; points: number | null };

export type OfflineEntry = { team: Team; place: number | null; points: number };

/** host_offline_log()의 한 행 */
export type OfflineLog = {
  id: string;
  action: "confirm" | "edit" | "cancel";
  method: "rank" | "direct" | null;
  entries: OfflineEntry[];
  created_at: string;
};

/** admin_users() 결과. method: 사전 배정 / 관리자 배정 (self는 직접 선택 기능이 있던 때의 기록) */
export type TeamUser = {
  user_id: string;
  display_name: string | null;
  email: string | null;
  team: Team | null;
  method: "email" | "self" | "admin" | null;
  /** 호스트·관리자 계정은 참가자 배정 대상이 아니다. */
  is_admin: boolean;
  /** 참가자 화면이 마지막으로 접속을 알린 시각. 0017 이전 DB에서는 없다. */
  last_seen_at?: string | null;
  /** 마지막 접속이 30초 안인지 (서버 시각 기준, 0018) */
  online?: boolean;
};

// ── 릴레이 그림 퀴즈 ─────────────────────────────────────────

/** 그림 한 획. 좌표는 캔버스 크기 대비 0~1 비율이라 기기와 무관하게 같은 그림이 된다. */
export type RelayStroke = { id: string; pts: [number, number][] };

export type RelayRole = "guesser" | "drawer" | "other";
export type RelayResult = "correct" | "wrong" | "foul" | "skipped";

export type RelayTurn = {
  seq: number;
  user_id: string | null;
  name: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: "planned" | "skipped";
};

/** rr_state() 결과. 제시어(word)는 그리는 팀원에게만(진행 중), 판정 후에는 모두에게 온다. */
/** 속담 힌트. level 1: 덩어리별 글자 수, level 2: 각 덩어리의 첫 글자까지. 제시어 전체는 포함하지 않는다. */
export type RelayHint = { level: 1 | 2; words: { len: number; first: string | null }[] };

export type RelayState = {
  round_id: string;
  version: number;
  team: Team;
  round_no: number;
  rounds_per_team: number;
  status: "ready" | "running" | "done";
  role: RelayRole;
  word: string | null;
  /** 호스트가 공개한 힌트. 아직 없으면 null */
  hint: RelayHint | null;
  /** 0=없음, 1=글자 수, 2=첫 글자 (정답 점수 절반) */
  hint_level: number;
  draw_s: number;
  answer_s: number;
  starts_at: string | null;
  answer_starts_at: string | null;
  answer_ends_at: string | null;
  /** 룰렛 연출이 끝나 정답자·순서를 공개하는 시각. 그 전에는 서버가 정답자와 순서를 숨긴다. */
  announce_at: string | null;
  /** 룰렛에 돌릴 참가자 이름. 누가 정답자인지는 알 수 없다. */
  candidates: string[];
  result: RelayResult | null;
  points: number;
  guesser: { id: string; name: string | null } | null;
  turns: RelayTurn[];
};

export type RelayTeamSummary = { team: Team; done: number; correct: number; points: number };

export type RelaySummary = {
  rounds_per_team: number;
  points: number;
  teams: RelayTeamSummary[];
  rounds: {
    id: string;
    team: Team;
    round_no: number;
    result: RelayResult;
    points: number;
    word: string;
    guesser: string | null;
    drawers: string[];
  }[];
};

/** 차례별로 저장된 선 */
export type RelayDrawing = { seq: number; user_id: string | null; strokes: RelayStroke[] };
