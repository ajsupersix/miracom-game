import type { ComponentType } from "react";
import type { Attempt, Game, LeaderboardRow } from "@/lib/types";
import { formatCs, formatDiff } from "./stopwatch-777/format";
import Stopwatch from "./stopwatch-777/Stopwatch";

export type PlayProps = { game: Game; initialAttempts: Attempt[] };

type GameModule = {
  Play: ComponentType<PlayProps>;
  formatResult: (row: LeaderboardRow) => string;
  formatDetail: (row: LeaderboardRow, game: Game) => string;
};

/** 게임 추가: games 테이블에 행을 넣고 같은 id로 여기에 등록한다. */
export const gameModules: Record<string, GameModule> = {
  "stopwatch-777": {
    Play: Stopwatch,
    formatResult: (row) => `${formatCs(row.result_value)}초`,
    formatDetail: (row, game) => formatDiff(row.result_value - game.target_value),
  },
};
