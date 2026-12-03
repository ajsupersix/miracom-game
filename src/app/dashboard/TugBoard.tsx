"use client";

import DrawReveal from "@/components/DrawReveal";
import TugBracket, { Placements } from "@/components/TugBracket";
import { PowerRanking } from "@/components/TugResults";
import TugScene from "@/components/TugScene";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { useTug } from "@/hooks/useTug";
import { useTugBracket } from "@/hooks/useTugBracket";
import type { LeaderboardRow, MatchSlot, Team, TugBracket as Bracket, TugState } from "@/lib/types";
import { currentMatch, type TugStep } from "@/lib/tug";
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
  // 경기 사이에는 다음 경기(준비된 경기, 없으면 다음 대기 경기)의 대진을 보여 준다.
  const upcoming = bracket ? currentMatch(bracket.matches) : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-10">
      <DrawReveal bracket={bracket} />
      {winner ? (
        <TugAfter gameId={gameId} version={version} bracket={bracket} />
      ) : (
        <TugLive round={round} step={step} loaded={loaded} bracket={bracket} upcoming={upcoming} />
      )}
    </div>
  );
}

/** 경기 중: 줄다리기 장면(왼쪽)과 토너먼트 대진(오른쪽 380px) */
export function TugLive({
  round,
  step,
  loaded,
  bracket,
  upcoming,
}: {
  round: TugState | null;
  step: TugStep | null;
  loaded: boolean;
  bracket: Bracket | null;
  upcoming: { slot: MatchSlot; team_a: Team | null; team_b: Team | null } | null;
}) {
  return (
    <div className="flex min-h-0 flex-1 items-center gap-10">
      <div className="min-w-0 flex-1">
        <TugScene round={round} step={step} loaded={loaded} winner={null} upcoming={upcoming} />
      </div>
      <div className="w-[380px] shrink-0">
        <h2 className="mb-8 text-[40px] font-bold text-gold">토너먼트</h2>
        <TugBracket bracket={bracket} big />
      </div>
    </div>
  );
}

/** 끝난 뒤의 결과: 최종 순위와 파워 클리커 TOP 5. (판별 결과는 리더보드에서 본다.) */
function TugAfter({ gameId, version, bracket }: { gameId: string; version: number; bracket: Bracket | null }) {
  const { rows } = useLeaderboard(gameId, { refreshKey: version });
  return <TugAfterView bracket={bracket} rows={rows} />;
}

export function TugAfterView({ bracket, rows }: { bracket: Bracket | null; rows: LeaderboardRow[] | null }) {
  return (
    <>
      {bracket && bracket.placements.length > 0 && <Placements placements={bracket.placements} big compact={false} />}
      <PowerRanking rows={rows} big limit={5} />
    </>
  );
}
