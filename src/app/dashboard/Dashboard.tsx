"use client";

import { AnimatePresence, LayoutGroup, motion, MotionConfig } from "motion/react";
import { useState } from "react";
import GameTabs from "@/components/GameTabs";
import Logo from "@/components/Logo";
import { gameModules } from "@/games/registry";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { MEDALS } from "@/lib/medals";
import type { Game, LeaderboardRow } from "@/lib/types";

const LIST_SIZE = 10; // 4~13위

// 크기는 모두 16:9 무대 기준(cqh)이라 프로젝터 해상도와 무관하게 같은 비율로 보인다.
export default function Dashboard({ games, initialGameId }: { games: Game[]; initialGameId: string }) {
  const [selected, setSelected] = useState(initialGameId);
  const game = games.find((g) => g.id === selected);

  function select(id: string) {
    setSelected(id);
    history.replaceState(null, "", `?game=${encodeURIComponent(id)}`);
  }

  return (
    <main className="flex h-dvh items-center justify-center overflow-hidden">
      <div className="@container-size aspect-video w-[min(100vw,177.78dvh)]">
        <div className="flex h-full flex-col px-[4cqh] py-[3cqh]">
          <header className="flex items-center justify-between">
            <Logo className="h-[5cqh] w-auto" />
            <h1 className="text-[5.5cqh] font-bold tracking-tight">
              미라콤아이앤씨 People팀 <span className="gold-text">2026 송년회</span>
            </h1>
          </header>
          {game ? (
            <Board key={game.id} game={game} />
          ) : (
            <p className="m-auto text-[5cqh] text-white/60">준비된 게임이 없습니다.</p>
          )}
          {games.length > 1 && (
            <GameTabs games={games} selected={selected} onSelect={select} className="justify-center text-[2cqh]" />
          )}
        </div>
      </div>
    </main>
  );
}

function Board({ game }: { game: Game }) {
  const { rows, error } = useLeaderboard(game.id);
  const format = gameModules[game.id];
  const result = (row: LeaderboardRow) => format?.formatResult(row) ?? String(row.result_value);
  const top = rows?.slice(0, 3) ?? [];
  const rest = rows?.slice(3, 3 + LIST_SIZE) ?? [];

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 120, damping: 20 }}>
      <LayoutGroup>
        <div className="flex items-baseline justify-between pt-[1.5cqh]">
          <h2 className="text-[4.5cqh] font-bold text-gold">{game.title} 순위</h2>
          <p className="text-[3cqh] text-white/70" role="status">
            {error ? "연결 재시도 중…" : rows ? `참여 ${rows.length}명` : "불러오는 중…"}
          </p>
        </div>

        {rows?.length === 0 ? (
          <p className="m-auto text-[6cqh] text-white/70">첫 번째 기록을 기다리고 있습니다.</p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-[2.5cqh] py-[1.5cqh]">
            {/* 시상대: 2위 - 1위 - 3위 */}
            <ol className="grid h-[34cqh] shrink-0 grid-cols-3 items-end gap-[2cqh]">
              {[1, 0, 2].map((place) => {
                const row = top[place];
                const medal = MEDALS[place];
                const height = ["h-[34cqh]", "h-[31cqh]", "h-[29cqh]"][place];
                return (
                  <li
                    key={place}
                    className={`relative flex ${height} flex-col items-center justify-center overflow-hidden rounded-[2.5cqh] border-[0.5cqh] ${medal.className}`}
                  >
                    <span className={`text-[4cqh] font-bold ${medal.textClass}`}>{place + 1}위</span>
                    <AnimatePresence mode="popLayout" initial={false}>
                      {row ? (
                        <motion.div
                          key={row.user_id}
                          layoutId={row.user_id}
                          initial={{ opacity: 0, scale: 0.8 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0 }}
                          className="w-full px-[1cqh] text-center"
                        >
                          <p className={`truncate font-bold ${place === 0 ? "text-[8cqh]" : "text-[6.5cqh]"} leading-tight`}>
                            {row.display_name}
                          </p>
                          <p className={`text-[6cqh] font-bold leading-tight tabular-nums ${medal.textClass}`}>{result(row)}</p>
                          <p className="text-[2.8cqh] tabular-nums text-white/70">{format?.formatDetail(row, game)}</p>
                        </motion.div>
                      ) : (
                        <p key="empty" className="text-[5cqh] text-white/30">
                          도전자 대기
                        </p>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>

            <ol className="grid min-h-0 flex-1 grid-flow-col grid-cols-2 grid-rows-5 gap-x-[2cqh] gap-y-[1cqh]">
              <AnimatePresence initial={false}>
                {rest.map((row) => (
                  <motion.li
                    key={row.user_id}
                    layoutId={row.user_id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex min-h-0 items-center gap-[2cqh] rounded-[1.5cqh] border border-white/10 bg-white/5 px-[2.5cqh]"
                  >
                    <span className="w-[7cqh] text-[4cqh] font-bold tabular-nums text-white/60">{row.rank}</span>
                    <span className="min-w-0 flex-1 truncate text-[4.5cqh] font-bold">{row.display_name}</span>
                    <span className="text-[4.5cqh] font-bold tabular-nums">{result(row)}</span>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          </div>
        )}
      </LayoutGroup>
    </MotionConfig>
  );
}
