"use client";

import TugResults from "@/components/TugResults";
import TugScene from "@/components/TugScene";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { useTug } from "@/hooks/useTug";
import { useTugResults } from "@/hooks/useTugResults";
import type { Team } from "@/lib/types";
import { useTugSound } from "./useSounds";

type Props = { gameId: string; version: number; winner: Team | null; ended: boolean };

/** 줄다리기 대형 화면. winner는 공개된 승리 팀(직접 지정 포함). 끝나면 장면을 줄이고 아래에 결과를 보여 준다. */
export default function TugBoard({ gameId, version, winner, ended }: Props) {
  const { round, step, loaded } = useTug({ version, watch: true });
  useTugSound(round, step, winner);

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center gap-[1.5cqh]">
      <div className={`mx-auto transition-[width] duration-700 ${ended ? "w-[42%]" : "w-full"}`}>
        <TugScene round={round} step={step} loaded={loaded} winner={winner} />
      </div>
      {ended && <TugAfter gameId={gameId} version={version} />}
    </div>
  );
}

/** 끝난 뒤의 결과: 팀별 탭 수·평균, 판별 결과, 파워 클리커 TOP 10 */
function TugAfter({ gameId, version }: { gameId: string; version: number }) {
  const results = useTugResults(gameId, { refreshKey: version });
  const { rows } = useLeaderboard(gameId, { refreshKey: version });
  return <TugResults big results={results} rows={rows} />;
}
