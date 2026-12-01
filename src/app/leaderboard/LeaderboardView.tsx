"use client";

import { motion, MotionConfig } from "motion/react";
import { useState } from "react";
import GameTabs from "@/components/GameTabs";
import { gameModules } from "@/games/registry";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { useTrackPresence } from "@/hooks/usePresence";
import { MEDALS } from "@/lib/medals";
import type { Game } from "@/lib/types";

export default function LeaderboardView({ games, userId }: { games: Game[]; userId: string }) {
  const [selected, setSelected] = useState(games[0]?.id ?? "");
  const game = games.find((g) => g.id === selected);
  useTrackPresence(userId);

  if (!game) return <p className="text-white/60">준비된 게임이 없습니다.</p>;

  return (
    <>
      <GameTabs games={games} selected={selected} onSelect={setSelected} />
      <Ranking key={game.id} game={game} userId={userId} />
    </>
  );
}

export function Ranking({ game, userId }: { game: Game; userId: string }) {
  const { rows, error } = useLeaderboard(game.id);
  const format = gameModules[game.id];

  return (
    <section className="mt-4">
      {error && (
        <p role="alert" className="mb-2 text-sm text-red-300">
          순위를 새로 불러오지 못했습니다. 자동으로 다시 시도합니다.
        </p>
      )}
      {!rows && !error && <p className="text-white/60">불러오는 중…</p>}
      {rows?.length === 0 && <p className="py-10 text-center text-white/60">아직 기록이 없습니다.</p>}
      <MotionConfig reducedMotion="user">
        <ol className="space-y-2">
          {rows?.map((row) => {
            const medal = MEDALS[row.rank - 1];
            return (
              <motion.li
                layout
                key={row.user_id}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${
                  medal ? medal.className : "border-white/10 bg-white/5"
                } ${row.user_id === userId ? "ring-2 ring-brand" : ""}`}
              >
                <span className={`w-8 text-center text-xl font-bold tabular-nums ${medal?.textClass ?? "text-white/60"}`}>
                  {row.rank}
                </span>
                <span className="min-w-0 flex-1 truncate text-lg font-bold">
                  {row.display_name}
                  {row.user_id === userId && <span className="ml-2 text-xs font-normal text-gold">나</span>}
                </span>
                <span className="text-right tabular-nums">
                  <span className="block text-lg font-bold">{format?.formatResult(row) ?? row.result_value}</span>
                  <span className="block text-xs text-white/60">{format?.formatDetail(row, game)}</span>
                </span>
              </motion.li>
            );
          })}
        </ol>
      </MotionConfig>
    </section>
  );
}
