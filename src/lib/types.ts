export type Game = {
  id: string;
  title: string;
  description: string;
  max_attempts: number;
  target_value: number;
  config: GameConfig;
  mode: "individual" | "team";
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
