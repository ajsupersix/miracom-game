"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import TeamName from "@/components/TeamName";
import { useTeams } from "@/components/TeamsProvider";
import { signed } from "@/lib/bonus";
import { celebrate } from "@/lib/celebrate";
import { playSfx } from "@/lib/sound";
import type { TeamBonus } from "@/lib/types";

/** 화면에 머무는 시간 */
export const BONUS_SHOW_MS = 2800;

/**
 * 응원 점수를 준 순간 화면 가운데에 크게 보여 준다. 어떤 화면이든 그 위에 겹치고, 끝나면 원래 화면이 그대로 보인다.
 * 여러 건이 몰리면 queue 순서대로 하나씩 보여 준다.
 */
export default function BonusOverlay({ current, onDone }: { current?: TeamBonus; onDone: (id: string) => void }) {
  const teams = useTeams();
  const id = current?.id;
  const positive = (current?.points ?? 0) > 0;

  useEffect(() => {
    if (!id) return;
    // 사운드가 켜져 있을 때만 소리가 난다. (켜기 전에는 playSfx가 아무것도 하지 않는다.)
    playSfx(positive ? "bonus" : "penalty");
    if (positive) celebrate();
    const timer = setTimeout(() => onDone(id), BONUS_SHOW_MS);
    return () => clearTimeout(timer);
  }, [id, positive, onDone]);

  return (
    <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center" aria-live="assertive">
      <AnimatePresence mode="wait">
        {current && (
          <motion.div
            key={current.id}
            role="status"
            initial={{ opacity: 0, scale: 0.4, y: 40 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: -30 }}
            transition={{ type: "spring", stiffness: 180, damping: 14 }}
            className={`max-w-[100cqh] rounded-[4cqh] border-[0.8cqh] bg-navy/95 px-[6cqh] py-[4cqh] text-center shadow-[0_0_8cqh_rgba(0,0,0,0.6)] ${teams[current.team].border}`}
          >
            <p className="text-[9cqh] leading-none" aria-hidden>
              {positive ? "🎉" : "📉"}
            </p>
            <div className="mt-[1.5cqh]">
              <TeamName name={teams[current.team].name} size="8cqh" className={`text-center ${teams[current.team].text}`} />
            </div>
            <p className={`text-[14cqh] font-bold leading-tight tabular-nums ${positive ? "gold-text" : "text-white"}`}>
              {signed(current.points)}점!
            </p>
            {current.reason && <p className="mt-[1cqh] text-[6cqh] font-bold text-white wrap-anywhere">{current.reason}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
