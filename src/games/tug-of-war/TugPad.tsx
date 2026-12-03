"use client";

import { useTeams } from "@/components/TeamsProvider";
import type { Team } from "@/lib/types";

export type PadView =
  | { mode: "waiting" }
  | { mode: "countdown"; count: number }
  | { mode: "running"; left: number }
  | { mode: "closing" }
  | { mode: "done"; title: string; detail?: string };

type Props = {
  team: Team;
  taps: number;
  view: PadView;
  onTap: () => void;
  children?: React.ReactNode;
};

/** 줄다리기 휴대폰 화면의 모양. 진행 중에만 큰 원형 버튼을 누를 수 있다. */
export default function TugPad({ team, taps, view, onTap, children }: Props) {
  const teams = useTeams();
  const running = view.mode === "running";
  const done = view.mode === "done";

  function press(button: HTMLButtonElement) {
    // 비활성 버튼에도 pointerdown이 전달되는 브라우저가 있다.
    if (!running) return;
    onTap();
    button.animate?.([{ transform: "scale(0.92)", filter: "brightness(1.35)" }, { transform: "scale(1)" }], 140);
    navigator.vibrate?.(20); // iOS는 지원하지 않는다.
  }

  return (
    <main
      // 더블탭 확대, 텍스트 선택, 길게 누르기 메뉴를 막는다.
      onContextMenu={(e) => e.preventDefault()}
      className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-xl touch-manipulation select-none flex-col items-center gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 [-webkit-touch-callout:none] [-webkit-user-select:none]"
    >
      <div className="grid w-full grid-cols-3 items-end text-center">
        <p className={`text-2xl font-bold wrap-anywhere ${teams[team].text}`}>{teams[team].name}</p>
        <p>
          <span className="block text-sm text-white/70">남은 시간</span>
          <span className="text-4xl font-bold tabular-nums">{view.mode === "running" ? view.left : done ? 0 : "–"}</span>
        </p>
        <p>
          <span className="block text-sm text-white/70">내 탭</span>
          <span className="text-4xl font-bold tabular-nums">{taps}</span>
        </p>
      </div>

      {done && (
        <div className="w-full text-center" role="status">
          <p className="text-3xl font-bold text-gold">{view.title}</p>
          {view.detail && <p className="mt-1 text-white/80">{view.detail}</p>}
        </div>
      )}

      <div className="flex w-full flex-1 items-center justify-center">
        <button
          type="button"
          disabled={!running}
          // 마우스와 터치 모두 누르는 순간 센다. 여러 손가락도 각각 센다.
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            press(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (!e.repeat && (e.key === " " || e.key === "Enter")) press(e.currentTarget);
          }}
          className={`flex aspect-square shrink-0 touch-manipulation flex-col items-center justify-center rounded-[50%] border-8 font-bold text-white [-webkit-tap-highlight-color:transparent] ${
            done ? "h-[min(90vw,32rem,45dvh)]" : "h-[min(90vw,32rem,62dvh)]"
          } ${running ? `${teams[team].bg} border-white/70 shadow-2xl` : `${teams[team].border} bg-white/10 text-white/80`}`}
        >
          {view.mode === "countdown" && (
            <span className="text-[9rem] leading-none tabular-nums" aria-live="assertive">
              {view.count}
            </span>
          )}
          {view.mode === "running" && <span className="text-7xl">당겨!</span>}
          {view.mode === "waiting" && <span className="text-4xl">준비 중…</span>}
          {view.mode === "closing" && <span className="text-4xl">집계 중…</span>}
          {done && (
            <>
              <span className="text-2xl">내 탭</span>
              <span className="text-7xl tabular-nums">{taps}</span>
            </>
          )}
        </button>
      </div>
      {children}
    </main>
  );
}
