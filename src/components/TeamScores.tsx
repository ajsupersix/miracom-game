import { TEAMS } from "@/lib/teams";
import type { TeamScore } from "@/lib/types";

/** 휴대폰·사회자 화면의 팀 누적 점수 */
export default function TeamScores({ scores }: { scores: TeamScore[] | null }) {
  return (
    <dl className="mb-4 grid w-full grid-cols-2 gap-3">
      {(["A", "B"] as const).map((team) => (
        <div key={team} className={`rounded-2xl border-2 bg-white/5 py-3 text-center ${TEAMS[team].border}`}>
          <dt className={`font-bold ${TEAMS[team].text}`}>{TEAMS[team].name}</dt>
          <dd className="text-4xl font-bold tabular-nums">{scores?.find((s) => s.team === team)?.points ?? "–"}</dd>
        </div>
      ))}
    </dl>
  );
}
