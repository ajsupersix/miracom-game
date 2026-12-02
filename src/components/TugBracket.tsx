"use client";

import { useTeams } from "@/components/TeamsProvider";
import { MATCH_LABEL } from "@/lib/tug";
import type { Team, TugBracket as Bracket, TugMatch } from "@/lib/types";

type Props = {
  bracket: Bracket | null;
  /** 휴대폰·사회자용 작은 표 */
  compact?: boolean;
  /** 프로젝터용: 크기를 화면 높이(cqh) 기준으로 */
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
    return <p className={`text-center text-white/70 ${big ? "text-[3cqh]" : "text-sm"}`}>대진표가 아직 없습니다.</p>;
  }
  const bySlot = new Map(bracket.matches.map((m) => [m.slot, m]));
  const next = bracket.matches.find((m) => m.status === "pending")?.slot ?? null;
  const gap = big ? "gap-[1.5cqh]" : compact ? "gap-2" : "gap-3";

  return (
    <section aria-label="토너먼트 대진표" className="w-full">
      <div className={`grid grid-cols-2 ${gap}`}>
        {COLUMNS.flat().map((slot) => {
          const match = bySlot.get(slot);
          return match ? <MatchCard key={slot} match={match} next={next === slot} big={big} compact={compact} /> : null;
        })}
      </div>
      {bracket.placements.length > 0 && <Placements placements={bracket.placements} big={big} compact={compact} />}
    </section>
  );
}

function MatchCard({ match, next, big, compact }: { match: TugMatch; next: boolean; big: boolean; compact: boolean }) {
  const done = match.status === "done";
  const size = big ? "text-[3.2cqh]" : compact ? "text-sm" : "text-base";
  return (
    <div
      className={`rounded-xl border-2 bg-white/5 ${big ? "rounded-[2cqh] p-[1.5cqh]" : "p-2"} ${
        next ? "border-gold shadow-[0_0_1.5cqh_rgba(229,192,123,0.5)]" : "border-white/10"
      }`}
      aria-current={next ? "step" : undefined}
    >
      <p className={`mb-1 font-bold text-gold ${big ? "text-[2.6cqh]" : "text-xs"}`}>
        {MATCH_LABEL[match.slot]}
        {next && <span className="ml-1 text-white/80">· 다음</span>}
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
  if (!team) return <p className={`truncate ${size} text-white/35`}>미정</p>;
  return (
    <p
      className={`flex items-center gap-1 truncate font-bold ${size} ${teams[team].text} ${state === "lose" ? "opacity-40" : ""}`}
    >
      <span className="truncate">{teams[team].name}</span>
      {state === "win" && <span aria-label="승리">🏆</span>}
    </p>
  );
}

const MEDAL = ["🥇", "🥈", "🥉", "4위"];

/** 최종 순위 */
export function Placements({
  placements,
  big,
  compact,
}: {
  placements: Bracket["placements"];
  big: boolean;
  compact: boolean;
}) {
  const teams = useTeams();
  return (
    <ol className={`mt-3 grid grid-cols-4 gap-2 text-center ${big ? "mt-[2cqh] gap-[1cqh]" : ""}`} aria-label="최종 순위">
      {placements.map((p) => (
        <li
          key={p.place}
          className={`rounded-xl border-2 bg-white/5 ${teams[p.team].border} ${big ? "rounded-[2cqh] py-[1cqh]" : "py-2"}`}
        >
          <span className={big ? "text-[3.4cqh]" : compact ? "text-lg" : "text-xl"}>{MEDAL[p.place - 1] ?? `${p.place}위`}</span>
          <span
            className={`block truncate px-1 font-bold ${teams[p.team].text} ${big ? "text-[3cqh]" : compact ? "text-xs" : "text-sm"}`}
          >
            {teams[p.team].name}
          </span>
        </li>
      ))}
    </ol>
  );
}
