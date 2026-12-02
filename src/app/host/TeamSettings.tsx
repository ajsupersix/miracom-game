"use client";

import { useState } from "react";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import type { Team } from "@/lib/types";
import type { Run } from "./HostPanel";

type Draft = { names: Record<Team, string>; capacity: string };

/** 팀명과 정원. 편집하는 동안에만 임시 값을 들고, 그 외에는 저장된 값을 보여 준다. */
export default function TeamSettings({ busy, run }: { busy: boolean; run: Run }) {
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const [draft, setDraft] = useState<Draft | null>(null);
  const values: Draft = draft ?? {
    names: Object.fromEntries(TEAM_IDS.map((id) => [id, teams[id].name])),
    capacity: String(teams[TEAM_IDS[0]]?.capacity ?? 8),
  };
  const capacity = Number(values.capacity);
  const names = TEAM_IDS.map((id) => values.names[id]?.trim() ?? "");
  const valid =
    names.every(Boolean) &&
    new Set(names.map((n) => n.toLowerCase())).size === names.length &&
    Number.isInteger(capacity) &&
    capacity >= 1 &&
    capacity <= 100;
  const input = "mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-3 font-bold outline-none focus:border-gold";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const saved = await run("host_set_teams", {
      p_names: Object.fromEntries(TEAM_IDS.map((id) => [id, values.names[id].trim()])),
      p_capacity: capacity,
    });
    if (saved) setDraft(null);
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-white/15 p-4">
      <h2 className="font-bold">팀 설정</h2>
      <div className="grid grid-cols-2 gap-3">
        {TEAM_IDS.map((id, i) => (
          <label key={id} className="block text-sm">
            <span className={`font-bold ${teams[id].text}`}>팀 {i + 1} 이름 (최대 10자)</span>
            <input
              value={values.names[id] ?? ""}
              maxLength={10}
              required
              onChange={(e) => setDraft({ ...values, names: { ...values.names, [id]: e.target.value } })}
              className={input}
            />
          </label>
        ))}
      </div>
      <label className="block text-sm">
        <span className="text-white/70">팀당 정원 (직접 선택·사전 배정 공통)</span>
        <input
          type="number"
          min={1}
          max={100}
          value={values.capacity}
          onChange={(e) => setDraft({ ...values, capacity: e.target.value })}
          className={input}
        />
      </label>
      {draft && !valid && <p className="text-sm text-red-300">팀 이름은 비우거나 서로 같게 할 수 없습니다.</p>}
      <button disabled={busy || !draft || !valid} className="w-full rounded-xl bg-brand py-3 font-bold disabled:opacity-40">
        저장
      </button>
    </form>
  );
}
