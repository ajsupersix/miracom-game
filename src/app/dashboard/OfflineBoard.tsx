"use client";

import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import CountUp from "@/components/CountUp";
import TeamName from "@/components/TeamName";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { signed } from "@/lib/bonus";
import { HIDDEN } from "@/lib/offline";
import { playSfx } from "@/lib/sound";
import { rankTeams } from "@/lib/teams";
import type { Team, TeamScore } from "@/lib/types";
import { headlineSize } from "./Dashboard";

/** 획득 점수가 떠 있는 시간 */
const DELTA_MS = 3200;

/**
 * 오프라인 게임 중의 대형 화면: 게임 이름과 "중간 집계", 4팀 누적 점수(순위 순).
 * 최종 결과(FinalBoard)와 헷갈리지 않도록 우승 표시·메달·금색 강조·색종이·팡파르는 쓰지 않는다.
 * 사회자가 점수를 확정하면 팀별로 "+80"이 떠오르고 누적 숫자가 올라간다. 점수를 가린 동안에는 순위만 보인다.
 */
export default function OfflineBoard({ title, scores }: { title: string; scores: TeamScore[] | null }) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  const hidden = !!scores?.some((s) => s.points === null);
  const ranked = rankTeams(scores, ids);
  const deltas = useDeltas(scores, hidden);

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-center gap-10 text-center">
        <h1 className="min-w-0 font-bold leading-tight wrap-anywhere" style={{ fontSize: headlineSize(title, 96) }}>
          {title}
        </h1>
        <p className="shrink-0 rounded-full border-2 border-white/40 px-7 py-2 text-[36px] text-white/80">중간 집계</p>
      </header>
      <p className="mt-6 text-center text-[28px] text-white/60">
        {hidden ? "점수는 최종 결과 발표 때 공개합니다" : "오프라인 게임 점수를 더한 누적 점수"}
      </p>

      <LayoutGroup>
        <ol className="mt-auto mb-auto grid grid-cols-4 gap-10" aria-label="팀 누적 점수 (중간 집계)">
          {ranked.map(({ team, rank, points }) => (
            <motion.li
              key={team}
              layout="position"
              transition={{ type: "spring", stiffness: 220, damping: 26 }}
              className={`relative border-t-[6px] pt-8 text-center ${teams[team].border}`}
            >
              <Delta team={team} deltas={deltas} />
              <p className="text-[40px] font-bold text-white/70">{scores ? `${rank}위` : "–"}</p>
              <div className="mt-4 px-2">
                <TeamName name={teams[team].name} size="44px" className={`text-center ${teams[team].text}`} />
              </div>
              <p className="mt-8 text-[120px] font-bold leading-none tabular-nums">
                {hidden ? HIDDEN : <CountUp value={scores ? points : undefined} />}
              </p>
            </motion.li>
          ))}
        </ol>
      </LayoutGroup>
    </div>
  );
}

type Deltas = { id: number; points: Record<Team, number> } | null;

/** 누적 점수가 바뀐 팀과 바뀐 만큼. 처음 읽은 점수와 가린 동안에는 연출하지 않는다. */
function useDeltas(scores: TeamScore[] | null, hidden: boolean): Deltas {
  const [deltas, setDeltas] = useState<Deltas>(null);
  const before = useRef<Record<Team, number> | null>(null);
  const key = scores?.map((s) => `${s.team}:${s.points}`).join() ?? "";

  useEffect(() => {
    if (!scores || hidden) {
      before.current = null;
      return;
    }
    const now = Object.fromEntries(scores.map((s) => [s.team, s.points ?? 0]));
    const prev = before.current;
    before.current = now;
    if (!prev) return;
    const changed = Object.fromEntries(
      Object.entries(now)
        .filter(([team, points]) => points !== (prev[team] ?? 0))
        .map(([team, points]) => [team, points - (prev[team] ?? 0)]),
    );
    if (Object.keys(changed).length === 0) return;
    setDeltas({ id: Date.now(), points: changed });
    // 사운드가 켜져 있을 때만 소리가 난다.
    playSfx("bonus");
    // scores는 key가 바뀔 때만 새로 본다. (같은 점수를 다시 읽어도 연출하지 않는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, hidden]);

  useEffect(() => {
    if (!deltas) return;
    const timer = setTimeout(() => setDeltas(null), DELTA_MS);
    return () => clearTimeout(timer);
  }, [deltas]);

  return deltas;
}

function Delta({ team, deltas }: { team: Team; deltas: Deltas }) {
  const points = deltas?.points[team];
  return (
    <AnimatePresence>
      {points !== undefined && (
        <motion.span
          key={deltas!.id}
          initial={{ opacity: 0, y: 24, scale: 0.6 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -24 }}
          transition={{ type: "spring", stiffness: 200, damping: 16 }}
          className="absolute -top-16 left-1/2 -translate-x-1/2 rounded-full bg-white px-6 py-1 text-[48px] font-bold text-ink tabular-nums"
          aria-hidden
        >
          {signed(points)}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
