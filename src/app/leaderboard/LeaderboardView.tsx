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
import { useOfflineScores } from "@/hooks/useOfflineScores";
import { maskScores } from "@/lib/offline";
import { useTrackPresence } from "@/hooks/usePresence";
import { useTeamBonus } from "@/hooks/useTeamBonus";
import { useTeamGameScores } from "@/hooks/useTeamGameScores";
import { useTeamScores } from "@/hooks/useTeamScores";
import { useTugResults } from "@/hooks/useTugResults";
import { gameStatus, type StageInfo } from "@/lib/leaderboard";
import { MEDALS } from "@/lib/medals";
import type { EventState, Game } from "@/lib/types";

const TEAM_TAB = "team";
const LIVE_POLL_MS = 3000;

type Props = { games: Game[]; stages: StageInfo[]; initial: EventState; userId: string };

/** 팀 종합 + 등록된 게임 순서대로 만든 탭. 모든 탭이 자동으로 갱신된다. */
export default function LeaderboardView({ games, stages, initial, userId }: Props) {
  const { state } = useEventState(initial);
  const bonus = useTeamBonus();
  const totals = maskScores(useTeamScores(state.version, bonus.revision), state.scores_hidden);
  const gameScores = useTeamGameScores(state.version);
  const offlineRaw = useOfflineScores(state.version);
  const offline = offlineRaw && { ...offlineRaw, scores: maskScores(offlineRaw.scores, state.scores_hidden)! };
  const [selected, setSelected] = useState(TEAM_TAB);
  useTrackPresence();

  // 사회자가 결과를 공개한 게임만 진행 순서대로 보여 준다.
  const revealed = new Set(gameScores?.map((s) => s.game_id));
  const shown = games.filter((g) => revealed.has(g.id));
  const tabs: Tab[] = [{ id: TEAM_TAB, label: "팀 종합" }, ...shown.map((g) => ({ id: g.id, label: g.title }))];
  const game = shown.find((g) => g.id === selected);

  return (
    <>
      <GameTabs tabs={tabs} selected={selected} onSelect={setSelected} />
      <div role="tabpanel" className="mt-4">
        {!game ? (
          <TeamSummary games={shown} totals={totals} gameScores={gameScores} bonus={bonus.items} offline={offline} />
        ) : (
          <GamePanel
            key={game.id}
            game={game}
            live={gameStatus(game.id, stages, state) === "live"}
            version={state.version}
            userId={userId}
          />
        )}
      </div>
    </>
  );
}

/** 게임 유형(개인전/팀전)과 순위 기준 설정에 따라 알맞은 화면을 고른다. */
function GamePanel({ game, live, version, userId }: { game: Game; live: boolean; version: number; userId: string }) {
  if (game.config.engine === "relay") return <RelayResults live={live} version={version} />;
  if (game.config.engine === "tug") return <TugPanel game={game} live={live} version={version} userId={userId} />;
  if (game.mode === "individual") return <Ranking game={game} userId={userId} live={live} version={version} />;
  return <p className="py-10 text-center text-white/70">현장에서 진행하는 팀 게임입니다. 점수는 팀 종합에서 확인하세요.</p>;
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
      <p className="mb-3 text-sm text-white/70">순위 기준: {rankLabel(game)}</p>
      {error && (
        <p role="alert" className="mb-2 text-sm text-danger">
          순위를 새로 불러오지 못했습니다. 자동으로 다시 시도합니다.
        </p>
      )}
      {!rows && !error && <p className="text-white/70">불러오는 중…</p>}
      {rows?.length === 0 && <p className="py-10 text-center text-white/70">아직 기록이 없습니다.</p>}
      <MotionConfig reducedMotion="user">
        <ol className="space-y-2">
          {rows?.map((row) => {
            const medal = MEDALS[row.rank - 1];
            return (
              <motion.li
                layout
                key={row.user_id}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${
                  medal ? medal.className : "border-white/15 surface"
                } ${row.user_id === userId ? "ring-2 ring-brand" : ""}`}
              >
                <span className={`w-8 text-center text-xl font-bold tabular-nums ${medal?.textClass ?? "text-white/70"}`}>
                  {row.rank}
                </span>
                <span className="min-w-0 flex-1 truncate text-lg font-bold">
                  {row.display_name}
                  {row.user_id === userId && <span className="ml-2 text-xs font-normal text-gold">나</span>}
                </span>
                <TeamBadge team={row.team} />
                <span className="text-right tabular-nums">
                  <span className="block text-lg font-bold">{format.formatResult(row)}</span>
                  <span className="block text-xs text-white/70">{format.formatDetail(row, game)}</span>
                </span>
              </motion.li>
            );
          })}
        </ol>
      </MotionConfig>
    </section>
  );
}
