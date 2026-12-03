"use client";

import { AnimatePresence, LayoutGroup, motion, MotionConfig } from "motion/react";
import TeamBadge from "@/components/TeamBadge";
import { formatsFor } from "@/games/ranking";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { MEDALS } from "@/lib/medals";
import type { Game, LeaderboardRow } from "@/lib/types";
import { useHitSound } from "./useSounds";

/** 화면에는 TOP 10까지만 보여 준다. 시상대 3명 + 4~10위 7명. */
const LIST_SIZE = 7;

const PODIUM_LINE = ["border-gold", "border-silver", "border-bronze"];

/** hitSound: 진행 중일 때만 정확히 맞힌 사람이 나오면 효과음을 낸다. */
export default function Board({ game, heading, hitSound = false }: { game: Game; heading: string; hitSound?: boolean }) {
  const { rows, error } = useLeaderboard(game.id);
  useHitSound(rows, hitSound);
  return <BoardView game={game} heading={heading} rows={rows} error={error} />;
}

export function BoardView({
  game,
  heading,
  rows,
  error,
}: {
  game: Game;
  heading: string;
  rows: LeaderboardRow[] | null;
  error: boolean;
}) {
  const format = formatsFor(game);
  const result = (row: LeaderboardRow) => format.formatResult(row);
  const top = rows?.slice(0, 3) ?? [];
  const rest = rows?.slice(3, 3 + LIST_SIZE) ?? [];

  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 120, damping: 20 }}>
      <LayoutGroup>
        <div className="flex items-baseline justify-between">
          <h2 className="text-[64px] font-bold leading-tight text-gold">{heading}</h2>
          <p className="text-2xl text-white/70" role="status">
            {error ? "연결 재시도 중…" : rows ? `참여 ${rows.length}명` : "불러오는 중…"}
          </p>
        </div>

        {rows?.length === 0 ? (
          <p className="m-auto text-[56px] text-white/70">첫 번째 기록을 기다리고 있습니다.</p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col justify-center gap-14">
            {/* 시상대: 2위 - 1위 - 3위. 상자 대신 메달 색 선으로 구분한다. */}
            <ol className="grid shrink-0 grid-cols-3 items-start gap-10">
              {[1, 0, 2].map((place) => {
                const row = top[place];
                const medal = MEDALS[place];
                return (
                  <li key={place} className={`border-t-4 pt-6 text-center ${PODIUM_LINE[place]} ${place === 0 ? "" : "mt-10"}`}>
                    <span className={`text-[40px] font-bold ${medal.textClass}`}>{place + 1}위</span>
                    <AnimatePresence mode="popLayout" initial={false}>
                      {row ? (
                        <motion.div
                          key={row.user_id}
                          layoutId={row.user_id}
                          initial={{ opacity: 0, scale: 0.8 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0 }}
                          className="mt-2"
                        >
                          <p className={`truncate font-bold leading-tight ${place === 0 ? "text-[64px]" : "text-[56px]"}`}>
                            {row.display_name}
                          </p>
                          <p className={`font-bold leading-tight tabular-nums ${medal.textClass} ${place === 0 ? "text-[96px]" : "text-[80px]"}`}>
                            {result(row)}
                          </p>
                          <p className="text-2xl tabular-nums text-white/70">
                            {format.formatDetail(row, game)}
                            <TeamBadge fixed team={row.team} className="ml-4 text-2xl" />
                          </p>
                        </motion.div>
                      ) : (
                        <p key="empty" className="mt-6 text-[40px] text-white/55">
                          도전자 대기
                        </p>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>

            <ol className="grid grid-flow-col grid-cols-2 grid-rows-4 gap-x-20 gap-y-3">
              <AnimatePresence initial={false}>
                {rest.map((row) => (
                  <motion.li
                    key={row.user_id}
                    layoutId={row.user_id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex h-16 items-center gap-6 border-b border-white/10"
                  >
                    <span className="w-14 text-[40px] font-bold tabular-nums text-white/70">{row.rank}</span>
                    <span className="min-w-0 flex-1 truncate text-[40px] font-bold">{row.display_name}</span>
                    <TeamBadge fixed team={row.team} className="text-2xl" />
                    <span className="text-[40px] font-bold tabular-nums">{result(row)}</span>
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
