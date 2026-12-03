"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEventState } from "@/hooks/useEventState";
import { useTrackPresence } from "@/hooks/usePresence";
import type { EventState } from "@/lib/types";

const TABS = [
  { href: "/host", label: "진행" },
  { href: "/host/teams", label: "팀 배정" },
  { href: "/host/games", label: "게임 설정" },
  { href: "/host/event", label: "행사 정보" },
  { href: "/host/admin", label: "관리" },
];

const PHASE = { ready: "준비", live: "진행 중", ended: "종료" };

/** 모든 호스트 페이지 위에 붙는 탭 메뉴와 현재 스테이지 표시. 상태는 DB/Realtime에서 읽으므로 탭을 옮겨도 게임에 영향이 없다. */
export default function HostShell({ initial, children }: { initial: EventState; children: React.ReactNode }) {
  const { state } = useEventState(initial);
  // 호스트도 접속을 남긴다. 접속 현황에서는 참가자와 따로 "호스트 접속"으로 보인다.
  useTrackPresence();
  const path = usePathname();
  const status = state.kind === "game" ? `${state.title} · ${PHASE[state.phase]}${state.revealed ? " · 결과 공개" : ""}` : state.title;

  return (
    <>
      <div className="host-ui sticky top-0 z-30 border-b border-white/10 bg-navy/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1760px] flex-wrap items-center gap-x-8 gap-y-1 px-4 xl:px-20">
          <nav aria-label="호스트 메뉴" className="flex gap-1">
            {TABS.map((tab) => {
              const active = tab.href === "/host" ? path === "/host" : path.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`px-5 py-3 text-xl font-bold ${active ? "border-b-4 border-gold text-gold" : "text-white/70"}`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
          <p role="status" className="ml-auto text-lg text-white/70">
            현재 <strong className="text-white">{status}</strong>
          </p>
          <Link href="/dashboard" target="_blank" className="text-lg text-white/70 underline">
            대시보드
          </Link>
        </div>
      </div>
      {children}
    </>
  );
}
