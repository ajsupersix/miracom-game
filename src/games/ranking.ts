import type { Game, LeaderboardRow, RankBy } from "@/lib/types";
import { gameModules } from "./registry";
import { formatCs, formatDiff } from "./stopwatch-777/format";

export const rankByOf = (game: Game): RankBy => game.rank_by ?? "closest_to_target";

/** 리더보드 머리말: 이 게임은 무엇으로 순위를 매기는가 */
export function rankLabel(game: Game) {
  switch (rankByOf(game)) {
    case "most_taps":
      return "탭 수가 많은 순";
    case "shortest_time":
      return "기록이 짧은 순";
    default:
      return game.target_value > 0 ? `${formatCs(game.target_value)}초와의 차이가 작은 순` : "목표와의 차이가 작은 순";
  }
}

type Formats = {
  formatResult: (row: LeaderboardRow) => string;
  formatDetail: (row: LeaderboardRow, game: Game) => string;
};

/** 순위 기준별 기본 표시. 게임 전용 표시가 registry에 있으면 그것을 쓴다. */
const DEFAULT_FORMATS: Record<RankBy, Formats> = {
  closest_to_target: {
    formatResult: (row) => `${formatCs(row.result_value)}초`,
    formatDetail: (row, game) => formatDiff(row.result_value - game.target_value),
  },
  most_taps: { formatResult: (row) => `${row.result_value}회`, formatDetail: () => "" },
  shortest_time: { formatResult: (row) => `${formatCs(row.result_value)}초`, formatDetail: () => "" },
};

export const formatsFor = (game: Game): Formats => gameModules[game.id] ?? DEFAULT_FORMATS[rankByOf(game)];
