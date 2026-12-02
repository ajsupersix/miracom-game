"use client";

import TeamScores from "@/components/TeamScores";
import TeamName from "@/components/TeamName";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import TeamBadge from "@/components/TeamBadge";
import { bonusByReason, bonusTotals, signed } from "@/lib/bonus";
import type { GameStatus } from "@/lib/leaderboard";
import type { Game, Team, TeamBonus, TeamGameScore, TeamScore } from "@/lib/types";

type Props = {
  games: Game[];
  statusOf: (gameId: string) => GameStatus;
  totals: TeamScore[] | null;
  gameScores: TeamGameScore[] | null;
  /** 응원 점수 내역(취소 포함). 없으면 응원 점수 항목을 보여 주지 않는다. */
  bonus?: TeamBonus[];
  /** 프로젝터용: 글자를 크게 하고 누적 점수 카드는 생략한다. (대시보드 오른쪽에 이미 있다.) */
  big?: boolean;
};

/** 팀 종합: 팀별 누적 점수와 게임별 획득 점수 */
export default function TeamSummary({ games, statusOf, totals, gameScores, bonus, big = false }: Props) {
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const cell = big ? "px-[2cqh] py-[0.6cqh]" : "px-3 py-2";
  const text = big ? "text-[2.9cqh]" : "text-base";
  const points = (team: Team) => totals?.find((s) => s.team === team)?.points;
  const bonusSum = bonus ? bonusTotals(bonus) : null;
  const active = bonus?.filter((b) => !b.cancelled_at) ?? [];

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
              <th key={team} scope="col" className={`${cell} ${teams[team].text}`}>
                <TeamName name={teams[team].name} size={big ? "2.9cqh" : "1rem"} measure={false} className="text-right" />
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
                    <span className={`ml-2 font-normal text-white/65 ${big ? "text-[2.4cqh]" : "text-xs"}`}>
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
          {bonusSum && (
            <tr className="bg-white/5">
              <th scope="row" className={`${cell} rounded-l-xl text-left font-bold`}>
                👏 응원 점수
              </th>
              {TEAM_IDS.map((team, i) => (
                <td
                  key={team}
                  className={`${cell} text-right font-bold tabular-nums ${i === TEAM_IDS.length - 1 ? "rounded-r-xl" : ""} ${
                    (bonusSum[team] ?? 0) === 0 ? "text-white/30" : ""
                  }`}
                >
                  {(bonusSum[team] ?? 0) === 0 ? "–" : signed(bonusSum[team] ?? 0)}
                </td>
              ))}
            </tr>
          )}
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
      {!big && active.length > 0 && <BonusHistory items={active} />}
    </div>
  );
}

/** 응원 점수 지급 내역: 사유별 합계와 건별 내역 */
function BonusHistory({ items }: { items: TeamBonus[] }) {
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const groups = bonusByReason(items);
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

  return (
    <section className="mt-6" aria-label="응원 점수 내역">
      <h3 className="mb-2 font-bold text-gold">👏 응원 점수 내역</h3>
      <table className="w-full border-separate border-spacing-y-1 text-sm">
        <caption className="sr-only">사유별 응원 점수</caption>
        <thead>
          <tr className="text-white/70">
            <th scope="col" className="px-3 py-1 text-left font-normal">
              사유
            </th>
            {TEAM_IDS.map((team) => (
              <th key={team} scope="col" className={`px-3 py-1 ${teams[team].text}`}>
                <TeamName name={teams[team].name} size="0.875rem" measure={false} className="text-right" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.reason} className="bg-white/5">
              <th scope="row" className="rounded-l-xl px-3 py-2 text-left font-bold">
                {group.reason}
                {group.count > 1 && <span className="ml-1 text-xs font-normal text-white/65">{group.count}회</span>}
              </th>
              {TEAM_IDS.map((team, i) => (
                <td
                  key={team}
                  className={`px-3 py-2 text-right font-bold tabular-nums ${i === TEAM_IDS.length - 1 ? "rounded-r-xl" : ""} ${
                    (group.points[team] ?? 0) === 0 ? "text-white/30" : ""
                  }`}
                >
                  {(group.points[team] ?? 0) === 0 ? "–" : signed(group.points[team])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-white/70">건별 내역 보기 ({items.length}건)</summary>
        <ol className="mt-2 space-y-1">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2">
              <span className="tabular-nums text-white/65">{time(item.created_at)}</span>
              <TeamBadge team={item.team} />
              <span className="min-w-0 flex-1 truncate">{item.reason || "기타"}</span>
              <span className="font-bold tabular-nums">{signed(item.points)}</span>
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
