"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useTeamBook } from "@/components/TeamsProvider";
import type { Team, TugBracket } from "@/lib/types";

const SHUFFLE_MS = 2600;
const LOCK_MS = 900;
const HOLD_MS = 2500;
const TICK_MS = 110;

const SLOTS = ["준결승 1", "준결승 1", "준결승 2", "준결승 2"];

type Run = { order: Team[]; locked: number };

/** 대진을 무작위로 추첨했을 때 대시보드에 한 번 보여 주는 추첨 연출. 화면을 연 시점의 대진은 연출하지 않는다. */
export default function DrawReveal({ bracket }: { bracket: TugBracket | null }) {
  const { get, ids } = useTeamBook();
  const seen = useRef<number | null>(null);
  const [run, setRun] = useState<Run | null>(null);

  const drawNo = bracket?.draw_no ?? null;
  const [m1, m2] = bracket?.matches ?? [];
  const result =
    m1 && m2 && m1.team_a && m1.team_b && m2.team_a && m2.team_b ? [m1.team_a, m1.team_b, m2.team_a, m2.team_b] : null;
  const resultKey = result?.join("") ?? "";
  const via = bracket?.via_draw ?? false;

  useEffect(() => {
    if (drawNo === null) return;
    if (seen.current === null) {
      seen.current = drawNo; // 처음 불러온 대진은 연출 없이 보여 준다.
      return;
    }
    if (drawNo === seen.current) return;
    seen.current = drawNo;
    if (!via || !result) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => setRun({ order: result, locked: 0 }), 0));
    // 아직 정해지지 않은 자리는 무작위로 바뀐다.
    const shuffle = setInterval(() => {
      setRun((cur) =>
        cur && {
          ...cur,
          order: result.map((team, i) => (i < cur.locked ? team : ids[Math.floor(Math.random() * ids.length)])),
        },
      );
    }, TICK_MS);
    result.forEach((_, i) => timers.push(setTimeout(() => setRun((cur) => cur && { ...cur, locked: i + 1 }), SHUFFLE_MS + i * LOCK_MS)));
    timers.push(setTimeout(() => clearInterval(shuffle), SHUFFLE_MS + 4 * LOCK_MS));
    timers.push(setTimeout(() => setRun(null), SHUFFLE_MS + 4 * LOCK_MS + HOLD_MS));
    return () => {
      clearInterval(shuffle);
      timers.forEach(clearTimeout);
    };
    // result는 resultKey로 비교한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawNo, resultKey, via]);

  return (
    <AnimatePresence>
      {run && (
        <motion.div
          key="draw"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-[3cqh] bg-navy/95"
          role="status"
          aria-live="polite"
        >
          <p className="gold-text text-[6cqh] font-bold">🎲 대진 추첨</p>
          <div className="grid w-[80%] grid-cols-2 gap-x-[4cqh] gap-y-[2.5cqh]">
            {run.order.map((team, i) => {
              const entry = get(team);
              const locked = i < run.locked;
              return (
                <div key={i} className="text-center">
                  <p className="text-[2.6cqh] text-white/60">{SLOTS[i]}</p>
                  <p
                    className={`rounded-[2.5cqh] border-[0.6cqh] bg-white/5 px-[2cqh] py-[2cqh] text-[7cqh] font-bold leading-tight wrap-anywhere transition-transform ${entry.text} ${entry.border} ${
                      locked ? "scale-105" : "opacity-70"
                    }`}
                  >
                    {entry.name}
                  </p>
                  {i % 2 === 0 && <p className="mt-[1cqh] text-[3cqh] text-white/60">vs</p>}
                </div>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
