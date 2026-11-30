export type Game = {
  id: string;
  title: string;
  description: string;
  max_attempts: number;
  target_value: number;
  config: Record<string, number>;
  is_open: boolean;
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
