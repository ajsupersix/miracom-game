import type { ComponentType } from "react";
import type { Attempt, Game, LeaderboardRow } from "@/lib/types";
import { formatCs, formatDiff } from "./stopwatch-777/format";
import Stopwatch from "./stopwatch-777/Stopwatch";

/** open: 사회자가 게임을 진행 중인지 */
export type PlayProps = { game: Game; initialAttempts: Attempt[]; open: boolean };

type GameModule = {
  Play: ComponentType<PlayProps>;
  formatResult: (row: LeaderboardRow) => string;
  formatDetail: (row: LeaderboardRow, game: Game) => string;
};

/** 개인전 게임 추가: games·stages 테이블에 행을 넣고 games와 같은 id로 여기에 등록한다. */
export const gameModules: Record<string, GameModule> = {
  "stopwatch-777": {
    Play: Stopwatch,
    formatResult: (row) => `${formatCs(row.result_value)}초`,
    formatDetail: (row, game) => formatDiff(row.result_value - game.target_value),
  },
};
