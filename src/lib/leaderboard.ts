import type { EventState } from "./types";

export type StageInfo = { id: string; game_id: string | null; sort_order: number };

/** live: 진행 중 / upcoming: 아직 시작 전 / done: 끝났거나 지나간 게임 */
export type GameStatus = "live" | "upcoming" | "done";

export function gameStatus(gameId: string, stages: StageInfo[], state: Pick<EventState, "stage_id" | "phase">): GameStatus {
  const stage = stages.find((s) => s.game_id === gameId);
  if (!stage) return "done";
  if (stage.id === state.stage_id) return state.phase === "live" ? "live" : state.phase === "ready" ? "upcoming" : "done";
  const current = stages.find((s) => s.id === state.stage_id);
  return current && stage.sort_order > current.sort_order ? "upcoming" : "done";
}
