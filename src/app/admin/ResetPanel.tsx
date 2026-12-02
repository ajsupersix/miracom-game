"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import type { Game, Participant } from "@/lib/types";
import { resetGame } from "./actions";

export default function ResetPanel({ game, participants }: { game: Game; participants: Participant[] }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(resetGame, { message: "", failed: false });
  const exhausted = participants.filter((p) => p.exhausted).length;

  const buttons = [
    {
      scope: "exhausted",
      label: `${game.max_attempts}회를 모두 쓴 ${exhausted}명 초기화`,
      count: exhausted,
      className: "bg-brand",
    },
    { scope: "all", label: `전체 ${participants.length}명 초기화`, count: participants.length, className: "bg-red-600" },
  ];

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{game.title}</h2>
        <button type="button" onClick={() => router.refresh()} className="text-sm text-white/70 underline">
          새로고침
        </button>
      </div>
      <p className="text-sm text-white/70">초기화하면 도전 횟수와 순위 기록이 삭제되며 되돌릴 수 없습니다.</p>
      <form
        action={action}
        onSubmit={(e) => {
          const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
          if (!window.confirm(`${game.title}: ${button.textContent}\n되돌릴 수 없습니다. 계속할까요?`)) e.preventDefault();
        }}
        className="space-y-3"
      >
        <input type="hidden" name="gameId" value={game.id} />
        {buttons.map((b) => (
          <button
            key={b.scope}
            name="scope"
            value={b.scope}
            disabled={pending || b.count === 0}
            className={`w-full rounded-2xl py-4 font-bold transition active:scale-[0.98] disabled:opacity-50 ${b.className}`}
          >
            {b.label}
          </button>
        ))}
      </form>
      {state.message && (
        <p role="status" className={`text-center text-sm ${state.failed ? "text-red-300" : "text-gold"}`}>
          {state.message}
        </p>
      )}
      {participants.length > 0 && (
        <ul className="divide-y divide-white/10 text-sm">
          {participants.map((p) => (
            <li key={p.user_id} className="flex justify-between py-2">
              <span>{p.display_name}</span>
              <span className={`tabular-nums ${p.exhausted ? "text-gold" : "text-white/70"}`}>
                {p.attempts_used} / {game.max_attempts}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
