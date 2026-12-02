"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import EventInfoCard from "@/components/EventInfoCard";
import { useEventInfo } from "@/hooks/useEventInfo";
import type { EventInfo } from "@/lib/event-info";

/** 사회자가 /host에서 바꾼 내용과 입장 상태를 새로고침 없이 반영한다. */
export default function WelcomeLive({ initial }: { initial: EventInfo }) {
  const info = useEventInfo(initial);
  return (
    <>
      {info.welcome_message && (
        <p className="whitespace-pre-line text-center text-xl leading-relaxed text-white/90 wrap-anywhere">
          {info.welcome_message}
        </p>
      )}
      <EventInfoCard info={info} />
      <EntryArea open={info.entry_open} />
    </>
  );
}

/** 닫혀 있으면 안내 문구, 사회자가 열면 입장 버튼이 부드럽게 나타난다. */
function EntryArea({ open }: { open: boolean }) {
  return (
    <div className="mt-2 w-full" aria-live="polite">
      {/* 처음 그려질 때는 애니메이션 없이, 이후 바뀔 때만 전환한다. */}
      <AnimatePresence mode="wait" initial={false}>
        {open ? (
          <motion.div
            key="open"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          >
            <Link
              href="/"
              className="block w-full rounded-2xl bg-brand py-4 text-center text-lg font-bold shadow-[0_0_24px_rgba(0,125,197,0.45)] transition active:scale-[0.98]"
            >
              미니게임 입장하기
            </Link>
          </motion.div>
        ) : (
          <motion.p
            key="closed"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.4 }}
            className="soft-glow rounded-2xl border border-gold/30 bg-white/5 px-5 py-5 text-center text-lg leading-relaxed text-white/90"
          >
            미니게임은 곧 시작됩니다.
            <br />
            잠시만 기다려 주세요 <span className="sparkle inline-block text-gold">✨</span>
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
