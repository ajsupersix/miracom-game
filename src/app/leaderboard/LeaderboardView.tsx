"use client";

import { motion, MotionConfig } from "motion/react";
import { useState } from "react";
import GameTabs, { type Tab } from "@/components/GameTabs";
import TeamBadge from "@/components/TeamBadge";
import RelayResults from "@/components/RelayResults";
import TeamSummary from "@/components/TeamSummary";
import TugResults from "@/components/TugResults";
import { formatsFor, rankLabel } from "@/games/ranking";
import { useEventState } from "@/hooks/useEventState";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { useTrackPresence } from "@/hooks/usePresence";
import { useTeamBonus } from "@/hooks/useTeamBonus";
import { useTeamGameScores } from "@/hooks/useTeamGameScores";
import { useTeamScores } from "@/hooks/useTeamScores";
import { useTugResults } from "@/hooks/useTugResults";
import { gameStatus, type GameStatus, type StageInfo } from "@/lib/leaderboard";
import { MEDALS } from "@/lib/medals";
import type { EventState, Game } from "@/lib/types";

const TEAM_TAB = "team";
const LIVE_POLL_MS = 3000;

type Props = { games: Game[]; stages: StageInfo[]; initial: EventState; userId: string };

/** 팀 종합 + 등록된 게임 순서대로 만든 탭. 모든 탭이 자동으로 갱신된다. */
export default function LeaderboardView({ games, stages, initial, userId }: Props) {
  const { state } = useEventState(initial);
  const bonus = useTeamBonus();
  const totals = useTeamScores(state.version, bonus.revision);
  const gameScores = useTeamGameScores(state.version);
  const [selected, setSelected] = useState(TEAM_TAB);
  useTrackPresence(userId);

  const statusOf = (id: string) => gameStatus(id, stages, state);
  const tabs: Tab[] = [
    { id: TEAM_TAB, label: "🏆 팀 종합" },
    ...games.map((g) => {
      const status = statusOf(g.id);
      return { id: g.id, label: g.title, badge: status === "live" ? ("live" as const) : status === "upcoming" ? ("soon" as const) : undefined };
    }),
  ];
  const game = games.find((g) => g.id === selected);

  return (
    <>
      <GameTabs tabs={tabs} selected={selected} onSelect={setSelected} />
      <div role="tabpanel" className="mt-4">
        {!game ? (
          <TeamSummary games={games} statusOf={statusOf} totals={totals} gameScores={gameScores} bonus={bonus.items} />
        ) : (
          <GamePanel key={game.id} game={game} status={statusOf(game.id)} version={state.version} userId={userId} />
        )}
      </div>
    </>
  );
}

/** 게임 유형(개인전/팀전)과 순위 기준 설정에 따라 알맞은 화면을 고른다. */
function GamePanel({ game, status, version, userId }: { game: Game; status: GameStatus; version: number; userId: string }) {
  if (status === "upcoming") {
    return (
      <section className="rounded-3xl border border-white/10 bg-white/5 px-6 py-12 text-center">
        <p className="text-2xl font-bold text-gold">곧 시작</p>
        <p className="mt-3 text-white/70">{game.description}</p>
      </section>
    );
  }
  if (game.config.engine === "relay") return <RelayResults live={status === "live"} version={version} />;
  if (game.config.engine === "tug") return <TugPanel game={game} live={status === "live"} version={version} userId={userId} />;
  if (game.mode === "individual") return <Ranking game={game} userId={userId} live={status === "live"} version={version} />;
  return <p className="py-10 text-center text-white/60">현장에서 진행하는 팀 게임입니다. 점수는 팀 종합에서 확인하세요.</p>;
}

function TugPanel({ game, live, version, userId }: { game: Game; live: boolean; version: number; userId: string }) {
  const pollMs = live ? LIVE_POLL_MS : 15000;
  const results = useTugResults(game.id, { pollMs, refreshKey: version });
  const { rows } = useLeaderboard(game.id, { pollMs, refreshKey: version });
  return <TugResults results={results} rows={rows} userId={userId} />;
}

export function Ranking({
  game,
  userId,
  live = false,
  version = 0,
}: {
  game: Game;
  userId: string;
  live?: boolean;
  version?: number;
}) {
  const { rows, error } = useLeaderboard(game.id, { pollMs: live ? LIVE_POLL_MS : undefined, refreshKey: version });
  const format = formatsFor(game);

  return (
    <section>
      <p className="mb-3 text-sm text-white/60">순위 기준: {rankLabel(game)}</p>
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
                <TeamBadge team={row.team} />
                <span className="text-right tabular-nums">
                  <span className="block text-lg font-bold">{format.formatResult(row)}</span>
                  <span className="block text-xs text-white/60">{format.formatDetail(row, game)}</span>
                </span>
              </motion.li>
            );
          })}
        </ol>
      </MotionConfig>
    </section>
  );
}
