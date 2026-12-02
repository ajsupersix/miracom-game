"use client";

import DrawReveal from "@/components/DrawReveal";
import TugBracket, { Placements } from "@/components/TugBracket";
import TugResults from "@/components/TugResults";
import TugScene from "@/components/TugScene";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { useTug } from "@/hooks/useTug";
import { useTugBracket } from "@/hooks/useTugBracket";
import { useTugResults } from "@/hooks/useTugResults";
import type { Team, TugBracket as Bracket } from "@/lib/types";
import { useTugSound } from "./useSounds";

type Props = {
  gameId: string;
  version: number;
  /** 최종 우승 팀. 모든 경기가 끝나 순위가 확정되면 값이 있다. */
  winner: Team | null;
};

/** 줄다리기 토너먼트 대형 화면: 경기 장면과 대진표, 추첨 연출. 모든 경기가 끝나면 최종 순위와 결과를 보여 준다. */
export default function TugBoard({ gameId, version, winner }: Props) {
  const { round, step, loaded } = useTug({ version, watch: true });
  const bracket = useTugBracket(version, { pollMs: 3000 });
  // 경기마다 승자가 정해지면 팡파르를 울린다. (우승 팀은 마지막 경기의 승자이기도 하다.)
  useTugSound(round, step, winner ?? (round?.status === "done" ? round.winner_team : null));
  const upcoming = bracket?.matches.find((m) => m.status === "pending") ?? null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-[1.5cqh]">
      <DrawReveal bracket={bracket} />
      {winner ? (
        <TugAfter gameId={gameId} version={version} bracket={bracket} />
      ) : (
        <div className="flex min-h-0 flex-1 items-center gap-[2.5cqh]">
          <div className="min-w-0 flex-1">
            <TugScene round={round} step={step} loaded={loaded} winner={null} upcoming={upcoming} />
          </div>
          <div className="w-[34cqh] shrink-0">
            <h2 className="mb-[1cqh] text-center text-[3cqh] font-bold text-gold">토너먼트</h2>
            <TugBracket bracket={bracket} big />
          </div>
        </div>
      )}
    </div>
  );
}

/** 끝난 뒤의 결과: 최종 순위, 판별 결과, 파워 클리커 TOP 10 */
function TugAfter({ gameId, version, bracket }: { gameId: string; version: number; bracket: Bracket | null }) {
  const results = useTugResults(gameId, { refreshKey: version });
  const { rows } = useLeaderboard(gameId, { refreshKey: version });
  return (
    <>
      {bracket && bracket.placements.length > 0 && <Placements placements={bracket.placements} big compact={false} />}
      <TugResults big results={results} rows={rows} />
    </>
  );
}
