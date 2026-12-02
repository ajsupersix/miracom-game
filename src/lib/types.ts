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
  engine?: "tug";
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

export type Team = "A" | "B";

export type Phase = "ready" | "live" | "ended";

/** get_event_state() 결과 */
export type EventState = {
  stage_id: string;
  kind: "lobby" | "game" | "final";
  game_id: string | null;
  title: string;
  phase: Phase;
  revealed: boolean;
  winner_team: Team | null;
  next_title: string | null;
  version: number;
  reset_no: number;
};

export type TeamScore = { team: Team; points: number };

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

export type TugTotals = {
  round_id: string;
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
export type TugResults = { winner_team: Team | null; rounds: TugRoundResult[] };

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
export type TeamInfo = { team: Team; name: string; capacity: number; members: number; updated_at: string };

/** admin_users() 결과. method: 사전 배정 / 직접 선택 / 관리자 배정 */
export type TeamUser = {
  user_id: string;
  display_name: string | null;
  email: string | null;
  team: Team | null;
  method: "email" | "self" | "admin" | null;
};
