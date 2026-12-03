"use client";

import TeamName from "@/components/TeamName";
import { useTeams } from "@/components/TeamsProvider";
import { currentMatch, MATCH_LABEL } from "@/lib/tug";
import type { Team, TugBracket as Bracket, TugMatch } from "@/lib/types";

type Props = {
  bracket: Bracket | null;
  /** 휴대폰·사회자용 작은 표 */
  compact?: boolean;
  /** 프로젝터용(1920×1080 무대, px) */
  big?: boolean;
};

/** 보여 주는 순서: 준결승 두 경기 → 결승·3·4위전 */
const COLUMNS: Array<[Bracket["matches"][number]["slot"], Bracket["matches"][number]["slot"]]> = [
  ["sf1", "final"],
  ["sf2", "third"],
];

/** 줄다리기 토너먼트 대진표. 다음에 열릴 경기를 강조하고, 끝난 경기는 승자를 표시한다. */
export default function TugBracket({ bracket, compact = false, big = false }: Props) {
  if (!bracket || bracket.matches.length === 0) {
    return <p className={`text-center text-white/70 ${big ? "text-[32px]" : "text-sm"}`}>대진표가 아직 없습니다.</p>;
  }
  const bySlot = new Map(bracket.matches.map((m) => [m.slot, m]));
  const next = currentMatch(bracket.matches)?.slot ?? null;
  const gap = compact ? "gap-2" : "gap-3";

  return (
    <section aria-label="토너먼트 대진표" className="w-full">
      <div className={big ? "flex flex-col gap-8" : `grid grid-cols-2 ${gap}`}>
        {COLUMNS.flat().map((slot) => {
          const match = bySlot.get(slot);
          return match ? <MatchCard key={slot} match={match} next={next === slot} big={big} compact={compact} /> : null;
        })}
      </div>
      {bracket.placements.length > 0 && <Placements placements={bracket.placements} big={big} compact={compact} columns={2} />}
    </section>
  );
}

function MatchCard({ match, next, big, compact }: { match: TugMatch; next: boolean; big: boolean; compact: boolean }) {
  const done = match.status === "done";
  const size = big ? "32px" : compact ? "0.875rem" : "1rem";
  return (
    <div
      className={
        big
          ? `border-l-[6px] pl-6 ${next ? "border-gold" : "border-white/15"}`
          : `rounded-xl border-2 bg-white/5 p-2 ${next ? "border-gold shadow-[0_0_16px_rgba(229,192,123,0.5)]" : "border-white/10"}`
      }
      aria-current={next ? "step" : undefined}
    >
      <p className={`mb-1 font-bold text-gold ${big ? "text-[32px]" : "text-xs"}`}>
        {MATCH_LABEL[match.slot]}
        {next && <span className="ml-1 text-white/80">· {match.status === "running" ? "진행 중" : match.status === "ready" ? "준비" : "다음"}</span>}
        {match.rematch && <span className="ml-1 text-danger">· 재경기 필요</span>}
        {done && <span className="ml-1 text-white/70">· 종료</span>}
      </p>
      <Side team={match.team_a} state={sideState(match, match.team_a)} size={size} />
      <Side team={match.team_b} state={sideState(match, match.team_b)} size={size} />
    </div>
  );
}

function sideState(match: TugMatch, team: Team | null) {
  if (match.status !== "done" || !team) return "idle" as const;
  return match.winner_team === team ? ("win" as const) : ("lose" as const);
}

function Side({ team, state, size }: { team: Team | null; state: "idle" | "win" | "lose"; size: string }) {
  const teams = useTeams();
  if (!team) return <p className="truncate text-white/55" style={{ fontSize: size }}>미정</p>;
  return (
    <p className={`flex items-center gap-1 font-bold ${teams[team].text} ${state === "lose" ? "opacity-40" : ""}`}>
      <TeamName name={teams[team].name} size={size} className="flex-1" />
      {state === "win" && (
        <span aria-label="승리" className="shrink-0" style={{ fontSize: size }}>
          🏆
        </span>
      )}
    </p>
  );
}

const MEDAL = ["🥇", "🥈", "🥉", "4위"];

/** 최종 순위 */
export function Placements({
  placements,
  big,
  compact,
  columns = 4,
}: {
  placements: Bracket["placements"];
  big: boolean;
  compact: boolean;
  /** 좁은 곳(대진표 아래)에서는 2열로 두어 긴 팀 이름이 많이 쪼개지지 않게 한다. */
  columns?: 2 | 4;
}) {
  const teams = useTeams();
  return (
    <ol className={`mt-3 grid ${columns === 2 ? "grid-cols-2" : "grid-cols-4"} gap-2 text-center ${big ? "mt-10 gap-x-10 gap-y-6" : ""}`} aria-label="최종 순위">
      {placements.map((p) => (
        <li
          key={p.place}
          className={big ? `border-t-4 pt-4 ${teams[p.team].border}` : `rounded-xl border-2 bg-white/5 py-2 ${teams[p.team].border}`}
        >
          <span className={big ? "block text-[48px] leading-tight" : compact ? "text-lg" : "text-xl"}>{MEDAL[p.place - 1] ?? `${p.place}위`}</span>
          <span className={`block px-1 ${big ? "mt-3" : ""}`}>
            <TeamName
              name={teams[p.team].name}
              size={big ? "32px" : compact ? "0.75rem" : "0.875rem"}
              className={`text-center ${teams[p.team].text}`}
            />
          </span>
        </li>
      ))}
    </ol>
  );
}
