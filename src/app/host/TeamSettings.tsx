"use client";

import { useState } from "react";
import { useTeams } from "@/components/TeamsProvider";
import { TEAM_IDS } from "@/lib/teams";
import type { Team } from "@/lib/types";
import type { Run } from "./HostPanel";

type Draft = Record<Team, string> & { capacity: string };

/** 팀명과 정원. 편집하는 동안에만 임시 값을 들고, 그 외에는 저장된 값을 보여 준다. */
export default function TeamSettings({ busy, run }: { busy: boolean; run: Run }) {
  const teams = useTeams();
  const [draft, setDraft] = useState<Draft | null>(null);
  const values = draft ?? { A: teams.A.name, B: teams.B.name, capacity: String(teams.A.capacity) };
  const capacity = Number(values.capacity);
  const valid = values.A.trim() && values.B.trim() && Number.isInteger(capacity) && capacity >= 1 && capacity <= 100;
  const input = "mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-3 font-bold outline-none focus:border-gold";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const saved = await run("host_set_teams", { p_a_name: values.A, p_b_name: values.B, p_capacity: capacity });
    if (saved) setDraft(null);
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-white/15 p-4">
      <h2 className="font-bold">팀 설정</h2>
      <div className="grid grid-cols-2 gap-3">
        {TEAM_IDS.map((id) => (
          <label key={id} className="block text-sm">
            <span className={`font-bold ${teams[id].text}`}>팀 {id} 이름 (최대 10자)</span>
            <input
              value={values[id]}
              maxLength={10}
              required
              onChange={(e) => setDraft({ ...values, [id]: e.target.value })}
              className={input}
            />
          </label>
        ))}
      </div>
      <label className="block text-sm">
        <span className="text-white/70">직접 선택 팀 정원</span>
        <input
          type="number"
          min={1}
          max={100}
          value={values.capacity}
          onChange={(e) => setDraft({ ...values, capacity: e.target.value })}
          className={input}
        />
      </label>
      <button disabled={busy || !draft || !valid} className="w-full rounded-xl bg-brand py-3 font-bold disabled:opacity-40">
        저장
      </button>
    </form>
  );
}
