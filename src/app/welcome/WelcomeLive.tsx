"use client";

import EventInfoCard from "@/components/EventInfoCard";
import { useEventInfo } from "@/hooks/useEventInfo";
import type { EventInfo } from "@/lib/event-info";

/** 사회자가 /host에서 바꾼 내용을 바로 반영한다. */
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
    </>
  );
}
