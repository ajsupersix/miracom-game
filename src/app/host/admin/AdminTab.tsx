"use client";

import { useState } from "react";
import type { Game, Participant } from "@/lib/types";
import ResetPanel from "../../admin/ResetPanel";
import { useHostRun } from "../run";

export const RESET_WORD = "초기화";

export default function AdminTab({ sections }: { sections: { game: Game; participants: Participant[] }[] }) {
  const { run, busy, message, setMessage } = useHostRun();
  const [typed, setTyped] = useState("");

  async function resetAll() {
    if (typed !== RESET_WORD) return;
    if (!window.confirm("모든 게임 기록, 결과, 응원 점수를 지우고 처음 스테이지로 돌아갑니다. 계속할까요?")) return;
    if (!window.confirm("정말 초기화할까요? 되돌릴 수 없습니다. 행사 중에는 누르지 마세요.")) return;
    if (await run("host_reset_all")) {
      setMessage("전체 초기화를 마쳤습니다.");
      setTyped("");
    }
  }

  return (
    <main className="host-ui mx-auto max-w-[900px] px-4 py-6 xl:py-10">
      <h1 className="mb-6 text-[32px] font-bold">관리</h1>
      <p role="alert" className="mb-10 rounded-3xl bg-danger-fill/15 p-6 text-2xl font-bold text-danger ring-2 ring-danger-line">
        행사 중에는 사용하지 마세요. 초기화한 기록은 되돌릴 수 없습니다.
      </p>

      <section className="mb-12 space-y-4 rounded-3xl surface p-8">
        <h2 className="text-xl font-bold">기록 전체 초기화 (리허설용)</h2>
        <p className="text-white/70">모든 게임 기록·결과·응원 점수를 지우고 처음 스테이지로 돌아갑니다. 이름과 팀 배정은 유지됩니다.</p>
        <label className="block">
          <span className="text-white/70">실행하려면 「{RESET_WORD}」를 입력하세요</span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-3 outline-none focus:border-gold"
          />
        </label>
        <button
          disabled={busy || typed !== RESET_WORD}
          onClick={resetAll}
          className="min-h-16 w-full rounded-2xl border border-danger-line text-xl font-bold text-danger disabled:opacity-30"
        >
          기록 전체 초기화
        </button>
        {message && (
          <p role="status" className="text-gold">
            {message}
          </p>
        )}
      </section>

      <h2 className="mb-4 text-xl font-bold">게임별 기록 초기화</h2>
      <div className="space-y-10">
        {sections.map(({ game, participants }) => (
          <div key={game.id} className="rounded-3xl surface p-8">
            <ResetPanel game={game} participants={participants} />
          </div>
        ))}
      </div>
    </main>
  );
}
