"use client";

import TeamBadge from "@/components/TeamBadge";
import TeamName from "@/components/TeamName";
import { useTeams } from "@/components/TeamsProvider";
import { MEDALS } from "@/lib/medals";
import { MATCH_LABEL, teamValue } from "@/lib/tug";
import type { LeaderboardRow, Team, TugResults as Results, TugRoundResult } from "@/lib/types";

type Props = {
  results: Results | null;
  rows: LeaderboardRow[] | null;
  userId?: string;
};

const TOP = 10;

/** 줄다리기 결과: 승리 팀과 팀별 탭 수·1인당 평균, 판별 결과, 개인 탭 수 순위(파워 클리커) */
export default function TugResults({ results, rows, userId }: Props) {
  const teams = useTeams();
  const rounds = results?.rounds ?? [];
  const latest = rounds.at(-1);
  const winner = results?.winner_team ?? null;
  const tied = !winner && latest?.status === "done" && !latest.winner_team;

  const headline = winner
    ? `${teams[winner].name} 우승!`
    : tied
      ? "무승부! 다시 겨룹니다"
      : latest
        ? "경기 진행 중"
        : "아직 경기 전입니다";

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <p
          className={`text-center text-2xl font-bold wrap-anywhere ${winner ? teams[winner].text : "text-gold"}`}
          role="status"
        >
          {headline}
        </p>
        <div className="grid grid-cols-2 gap-3">
          {latest &&
            [latest.team_a, latest.team_b].map((team) => (
              <TeamCard key={team} team={team} round={latest} win={latest.winner_team === team} />
            ))}
        </div>
        {rounds.length > 0 && <Rounds rounds={rounds} />}
      </div>
      <PowerRanking rows={rows} userId={userId} />
    </div>
  );
}

function TeamCard({ team, round, win }: { team: Team; round: TugRoundResult; win: boolean }) {
  const teams = useTeams();
  const left = team === round.team_a;
  const taps = left ? round.a_taps : round.b_taps;
  const players = left ? round.a_players : round.b_players;
  const average = teamValue(taps, players, "average");

  return (
    <div
      className={`rounded-2xl border-2 bg-white/5 text-center px-2 py-4 ${teams[team].border} ${
        win ? "ring-4 ring-gold/70" : ""
      }`}
    >
      <div className={`flex items-center justify-center gap-1 ${teams[team].text}`}>
        {win && (
          <span className="shrink-0" aria-label="승리">
            🏆
          </span>
        )}
        <TeamName name={teams[team].name} size="1.125rem" className="text-center" />
      </div>
      <p className="text-5xl font-bold tabular-nums leading-tight">{taps}</p>
      <p className="text-sm text-white/70">총 탭 수</p>
      <p className="mt-2 text-xl font-bold tabular-nums text-gold">
        1인당 {average.toFixed(1)}회
      </p>
      <p className="text-xs text-white/65">참여 {players}명</p>
    </div>
  );
}

function Rounds({ rounds }: { rounds: TugRoundResult[] }) {
  const teams = useTeams();
  const outcome = (round: TugRoundResult) =>
    round.status === "running" ? "진행 중" : round.winner_team ? `${teams[round.winner_team].name} 승리` : "무승부";
  const score = (round: TugRoundResult) => {
    const value = (taps: number, players: number) =>
      round.win_metric === "average" ? teamValue(taps, players, "average").toFixed(1) : String(taps);
    return `${value(round.a_taps, round.a_players)} : ${value(round.b_taps, round.b_players)}`;
  };

  return (
    <section aria-label="판별 결과">
      <h3 className="text-sm font-bold text-white/70">판별 결과</h3>
      <ol className="mt-1 space-y-1 text-sm">
        {rounds.map((round) => (
          <li key={round.no} className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-1">
            <span className="text-white/70">{round.match_slot ? MATCH_LABEL[round.match_slot] : `${round.no}판`}</span>
            <span className="tabular-nums text-white/70">{score(round)}</span>
            <span className={`font-bold ${round.winner_team ? teams[round.winner_team].text : "text-white/80"}`}>
              {outcome(round)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 파워 클리커: 개인 탭 수 순위 TOP N (대시보드는 5명) */
export function PowerRanking({
  rows,
  userId,
  big = false,
  limit = TOP,
}: {
  rows: LeaderboardRow[] | null;
  userId?: string;
  big?: boolean;
  limit?: number;
}) {
  const top = rows?.slice(0, limit) ?? [];

  return (
    <section aria-label="파워 클리커" className="min-h-0">
      <h3 className={`font-bold text-gold ${big ? "mb-6 text-[40px]" : "mb-2 text-lg"}`}>파워 클리커 TOP {limit}</h3>
      {!rows && <p className={big ? "text-[32px] text-white/70" : "text-white/70"}>불러오는 중…</p>}
      {rows?.length === 0 && <p className={`text-white/70 ${big ? "text-[32px]" : ""}`}>아직 기록이 없습니다.</p>}
      <ol className={big ? "mx-auto max-w-[1000px]" : "space-y-2"}>
        {top.map((row) => {
          const medal = MEDALS[row.rank - 1];
          const me = row.user_id === userId;
          return (
            <li
              key={row.user_id}
              className={`flex min-w-0 items-center gap-2 ${
                big
                  ? "h-16 gap-6 border-b border-white/10 text-[36px]"
                  : `rounded-xl border px-3 py-2 ${medal ? medal.className : "border-white/10 bg-white/5"}`
              } ${me ? "ring-2 ring-brand" : ""}`}
            >
              <span className={`w-[1.6em] shrink-0 text-center font-bold tabular-nums ${medal?.textClass ?? "text-white/70"}`}>
                {row.rank}
              </span>
              <span className="min-w-0 flex-1 truncate font-bold">
                {row.display_name}
                {me && <span className="ml-1 text-[0.7em] font-normal text-gold">나</span>}
              </span>
              <TeamBadge fixed={big} team={row.team} className={big ? "text-2xl" : "text-xs"} />
              <span className="shrink-0 font-bold tabular-nums">{row.result_value}회</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
