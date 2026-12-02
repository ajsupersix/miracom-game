"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { createClient } from "@/lib/supabase/client";
import { withRo } from "@/lib/teams";
import type { Team } from "@/lib/types";

export default function ChooseTeam() {
  const router = useRouter();
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const [picked, setPicked] = useState<Team | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const full = (id: Team) => teams[id].members >= teams[id].capacity;

  // 관리자가 먼저 배정하면 바로 넘어간다.
  useEffect(() => {
    const timer = setInterval(async () => {
      const { data } = await createClient().rpc("my_team");
      if (data) router.replace("/");
    }, 5000);
    return () => clearInterval(timer);
  }, [router]);

  async function confirm(team: Team) {
    setBusy(true);
    setMessage("");
    const { error } = await createClient().rpc("choose_team", { p_team: team });
    if (!error || error.message.includes("ALREADY_ASSIGNED")) {
      router.replace("/");
      return;
    }
    setMessage(
      error.message.includes("TEAM_FULL")
        ? `${teams[team].name} 정원이 방금 마감됐습니다. 다른 팀을 골라 주세요.`
        : "저장하지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.",
    );
    setPicked(null);
    setBusy(false);
  }

  return (
    <div className="w-full space-y-4">
      {picked && !full(picked) ? (
        <div
          role="alertdialog"
          aria-labelledby="confirm-title"
          className={`space-y-5 rounded-3xl border-4 bg-white/10 p-6 ${teams[picked].border}`}
        >
          <p id="confirm-title" className="text-2xl font-bold wrap-anywhere">
            {withRo(teams[picked].name)} 참가할까요?
          </p>
          <p className="text-sm text-white/70">확정한 뒤에는 직접 바꿀 수 없습니다.</p>
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => setPicked(null)}
              disabled={busy}
              className="rounded-2xl border border-white/30 py-4 font-bold disabled:opacity-50"
            >
              다시 고르기
            </button>
            <button
              onClick={() => confirm(picked)}
              disabled={busy}
              className={`rounded-2xl py-4 font-bold disabled:opacity-50 ${teams[picked].bg}`}
            >
              {busy ? "저장 중…" : "확정"}
            </button>
          </div>
        </div>
      ) : (
        // 4팀을 2×2 카드로 보여 준다. 인원은 실시간으로 바뀐다.
        <div className="grid grid-cols-2 gap-3">
          {TEAM_IDS.map((id) => (
            <button
              key={id}
              disabled={full(id)}
              onClick={() => {
                setMessage("");
                setPicked(id);
              }}
              className={`flex min-h-40 flex-col items-center justify-center rounded-3xl px-2 py-6 text-white shadow-lg transition active:scale-[0.98] disabled:bg-neutral-600 disabled:text-white/60 ${
                full(id) ? "" : teams[id].bg
              }`}
            >
              <span className="block text-3xl font-bold wrap-anywhere">{teams[id].name}</span>
              <span className="mt-3 block text-xl tabular-nums" aria-live="polite">
                {teams[id].members}/{teams[id].capacity}명
              </span>
              {full(id) && <span className="mt-1 block font-bold">마감</span>}
            </button>
          ))}
        </div>
      )}
      <p role="status" className="text-sm text-red-300">
        {message}
        {TEAM_IDS.length > 0 && TEAM_IDS.every(full) && " 모든 팀의 정원이 찼습니다. 관리자에게 문의하세요."}
      </p>
    </div>
  );
}
