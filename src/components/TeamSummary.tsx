"use client";

import TeamScores from "@/components/TeamScores";
import { useTeams } from "@/components/TeamsProvider";
import type { GameStatus } from "@/lib/leaderboard";
import { TEAM_IDS } from "@/lib/teams";
import type { Game, Team, TeamGameScore, TeamScore } from "@/lib/types";

type Props = {
  games: Game[];
  statusOf: (gameId: string) => GameStatus;
  totals: TeamScore[] | null;
  gameScores: TeamGameScore[] | null;
  /** 프로젝터용: 글자를 크게 하고 누적 점수 카드는 생략한다. (대시보드 오른쪽에 이미 있다.) */
  big?: boolean;
};

/** 팀 종합: 팀별 누적 점수와 게임별 획득 점수 */
export default function TeamSummary({ games, statusOf, totals, gameScores, big = false }: Props) {
  const teams = useTeams();
  const cell = big ? "px-[2cqh] py-[0.9cqh]" : "px-3 py-2";
  const text = big ? "text-[3.3cqh]" : "text-base";
  const points = (team: Team) => totals?.find((s) => s.team === team)?.points;

  return (
    <div className={big ? "w-full" : ""}>
      {!big && <TeamScores scores={totals} />}
      <table className={`w-full border-separate border-spacing-y-1 ${text}`}>
        <caption className="sr-only">게임별 획득 점수</caption>
        <thead>
          <tr className="text-white/70">
            <th scope="col" className={`${cell} text-left font-normal`}>
              게임
            </th>
            {TEAM_IDS.map((team) => (
              <th key={team} scope="col" className={`${cell} text-right font-bold wrap-anywhere ${teams[team].text}`}>
                {teams[team].name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {games.map((game) => {
            const revealed = gameScores?.some((s) => s.game_id === game.id) ?? false;
            const status = statusOf(game.id);
            return (
              <tr key={game.id} className="bg-white/5">
                <th scope="row" className={`${cell} rounded-l-xl text-left font-bold`}>
                  {game.title}
                  {!revealed && (
                    <span className={`ml-2 font-normal text-white/50 ${big ? "text-[2.4cqh]" : "text-xs"}`}>
                      {status === "live" ? "진행 중" : status === "upcoming" ? "곧 시작" : "집계 전"}
                    </span>
                  )}
                </th>
                {TEAM_IDS.map((team, i) => (
                  <td
                    key={team}
                    className={`${cell} text-right font-bold tabular-nums ${i === TEAM_IDS.length - 1 ? "rounded-r-xl" : ""} ${
                      revealed ? "" : "text-white/30"
                    }`}
                  >
                    {revealed ? `+${gameScores?.find((s) => s.game_id === game.id && s.team === team)?.points ?? 0}` : "–"}
                  </td>
                ))}
              </tr>
            );
          })}
          <tr className="border-t border-gold/40 text-gold">
            <th scope="row" className={`${cell} text-left font-bold`}>
              누적 합계
            </th>
            {TEAM_IDS.map((team) => (
              <td key={team} className={`${cell} text-right font-bold tabular-nums`}>
                {points(team) ?? "–"}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
