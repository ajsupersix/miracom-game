"use client";

import TeamScores from "@/components/TeamScores";
import TeamName from "@/components/TeamName";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import TeamBadge from "@/components/TeamBadge";
import { bonusByReason, bonusTotals, signed } from "@/lib/bonus";
import { HIDDEN } from "@/lib/offline";
import type { Game, OfflineGame, OfflineScore, Team, TeamBonus, TeamGameScore, TeamScore } from "@/lib/types";

type Props = {
  /** 결과를 공개한 게임만 넘긴다. */
  games: Game[];
  totals: TeamScore[] | null;
  gameScores: TeamGameScore[] | null;
  /** 응원 점수 내역(취소 포함). 없으면 응원 점수 항목을 보여 주지 않는다. */
  bonus?: TeamBonus[];
  /** 오프라인 게임(진행 순서)과 확정 점수. 점수를 확정한 게임만 행으로 보인다. */
  offline?: { games: OfflineGame[]; scores: OfflineScore[] } | null;
};

/** 팀 종합: 팀별 누적 점수와 게임별 획득 점수 */
export default function TeamSummary({ games, totals, gameScores, bonus, offline }: Props) {
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const cell = "px-3 py-2";
  const points = (team: Team) => {
    const row = totals?.find((s) => s.team === team);
    return row && row.points === null ? HIDDEN : row?.points;
  };
  const offlineGames = offline?.games.filter((g) => offline.scores.some((s) => s.offline_game_id === g.id)) ?? [];
  const offlineCell = (gameId: string, team: Team) => {
    const row = offline?.scores.find((s) => s.offline_game_id === gameId && s.team === team);
    return !row ? "–" : row.points === null ? HIDDEN : signed(row.points);
  };
  const bonusSum = bonus ? bonusTotals(bonus) : null;
  const active = bonus?.filter((b) => !b.cancelled_at) ?? [];

  return (
    <div>
      <TeamScores scores={totals} />
      <table className="w-full border-separate border-spacing-y-1 text-base">
        <caption className="sr-only">게임별 획득 점수</caption>
        <thead>
          <tr className="text-white/70">
            <th scope="col" className={`${cell} text-left font-normal`}>
              게임
            </th>
            {TEAM_IDS.map((team) => (
              <th key={team} scope="col" className={`${cell} ${teams[team].text}`}>
                <TeamName name={teams[team].name} size="1rem" measure={false} className="text-right" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {games.map((game) => (
            <tr key={game.id} className="bg-white/5">
              <th scope="row" className={`${cell} rounded-l-xl text-left font-bold`}>
                {game.title}
              </th>
              {TEAM_IDS.map((team, i) => (
                <td
                  key={team}
                  className={`${cell} text-right font-bold tabular-nums ${i === TEAM_IDS.length - 1 ? "rounded-r-xl" : ""}`}
                >
                  +{gameScores?.find((s) => s.game_id === game.id && s.team === team)?.points ?? 0}
                </td>
              ))}
            </tr>
          ))}
          {offlineGames.map((game) => (
            <tr key={game.id} className="bg-white/5">
              <th scope="row" className={`${cell} rounded-l-xl text-left font-bold`}>
                <span className="mr-1.5 rounded border border-white/30 px-1 py-0.5 text-xs font-normal text-white/70">오프라인</span>
                {game.title}
              </th>
              {TEAM_IDS.map((team, i) => (
                <td
                  key={team}
                  className={`${cell} text-right font-bold tabular-nums ${i === TEAM_IDS.length - 1 ? "rounded-r-xl" : ""}`}
                >
                  {offlineCell(game.id, team)}
                </td>
              ))}
            </tr>
          ))}
          {bonusSum && (
            <tr className="bg-white/5">
              <th scope="row" className={`${cell} rounded-l-xl text-left font-bold`}>
                응원 점수
              </th>
              {TEAM_IDS.map((team, i) => (
                <td
                  key={team}
                  className={`${cell} text-right font-bold tabular-nums ${i === TEAM_IDS.length - 1 ? "rounded-r-xl" : ""} ${
                    (bonusSum[team] ?? 0) === 0 ? "text-white/55" : ""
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
      {active.length > 0 && <BonusHistory items={active} />}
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
      <h3 className="mb-2 font-bold text-gold">응원 점수 내역</h3>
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
                    (group.points[team] ?? 0) === 0 ? "text-white/55" : ""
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
