"use client";

import TeamName from "@/components/TeamName";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { HIDDEN } from "@/lib/offline";
import type { TeamScore } from "@/lib/types";

/** 점수가 없으면 "–", 가린 동안에는 "???" */
const scoreText = (scores: TeamScore[] | null, team: string) => {
  const row = scores?.find((s) => s.team === team);
  return !row ? "–" : row.points === null ? HIDDEN : row.points;
};

/** 휴대폰·사회자 화면의 팀 누적 점수 */
export default function TeamScores({ scores }: { scores: TeamScore[] | null }) {
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  return (
    <dl className="mb-4 grid w-full grid-cols-2 gap-3">
      {TEAM_IDS.map((team) => (
        <div key={team} className={`surface rounded-2xl border-2 py-3 text-center ${teams[team].border}`}>
          <dt className="px-2">
            <TeamName name={teams[team].name} size="1rem" className={`text-center ${teams[team].text}`} />
          </dt>
          <dd className="text-4xl font-bold tabular-nums">{scoreText(scores, team)}</dd>
        </div>
      ))}
    </dl>
  );
}
