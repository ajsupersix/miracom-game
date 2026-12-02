"use client";

import { useState } from "react";
import { useTeamBook } from "@/components/TeamsProvider";
import TugBracket from "@/components/TugBracket";
import { useTugBracket } from "@/hooks/useTugBracket";
import { MATCH_LABEL } from "@/lib/tug";
import type { Team } from "@/lib/types";
import type { Run } from "./HostPanel";

const SLOT_NAMES = ["준결승 1 · 왼쪽", "준결승 1 · 오른쪽", "준결승 2 · 왼쪽", "준결승 2 · 오른쪽"];

/** 줄다리기 토너먼트 대진: 랜덤 추첨 또는 직접 지정. 경기가 시작되면 바꿀 수 없다. */
export default function TugBracketPanel({
  version,
  live,
  busy,
  run,
}: {
  version: number;
  live: boolean;
  busy: boolean;
  run: Run;
}) {
  const bracket = useTugBracket(version, { pollMs: 3000 });
  const { list } = useTeamBook();
  const [picks, setPicks] = useState<Team[] | null>(null);

  const matches = bracket?.matches ?? [];
  const played = matches.some((m) => m.status === "done");
  const next = matches.find((m) => m.status === "pending");
  const locked = busy || live || played;
  const four = list.length === 4;
  const form = picks ?? [];
  const valid = form.length === 4 && form.every(Boolean) && new Set(form).size === 4;
  const select = "w-full rounded-xl border border-white/20 bg-navy px-3 py-3 font-bold outline-none focus:border-gold";

  async function draw() {
    if (matches.length > 0 && !window.confirm("대진을 다시 추첨합니다. 계속할까요?")) return;
    if (await run("host_draw_bracket")) setPicks(null);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    if (await run("host_set_bracket", { p_sf1_a: form[0], p_sf1_b: form[1], p_sf2_a: form[2], p_sf2_b: form[3] })) {
      setPicks(null);
    }
  }

  async function reset() {
    if (!window.confirm("대진과 모든 경기 기록을 지우고 토너먼트를 처음부터 다시 합니다. 계속할까요?")) return;
    await run("host_reset_tug");
  }

  return (
    <section className="space-y-3 rounded-2xl border border-white/15 surface p-4">
      <h2 className="font-bold">토너먼트 대진</h2>
      {!four && <p className="text-sm text-red-300">토너먼트는 팀이 4개일 때만 진행할 수 있습니다.</p>}
      <TugBracket bracket={bracket} compact />
      {next && next.team_a && next.team_b && (
        <p className="text-center text-sm text-gold" role="status">
          다음 경기: {MATCH_LABEL[next.slot]} — 「게임 시작」을 누르면 시작합니다.
        </p>
      )}
      {matches.length > 0 && !next && <p className="text-center text-sm text-gold">모든 경기가 끝났습니다.</p>}

      <div className="grid grid-cols-2 gap-3">
        <button
          disabled={locked || !four}
          onClick={draw}
          className="rounded-xl bg-gold py-3 font-bold text-ink disabled:opacity-30"
        >
          🎲 랜덤 추첨
        </button>
        <button
          disabled={locked || !four}
          onClick={() => setPicks(picks ? null : matches.slice(0, 2).flatMap((m) => [m.team_a ?? "", m.team_b ?? ""]))}
          aria-expanded={picks !== null}
          className="rounded-xl border border-white/30 py-3 font-bold disabled:opacity-30"
        >
          직접 정하기
        </button>
      </div>
      {played && <p className="text-xs text-white/65">경기가 끝난 뒤에는 대진을 바꿀 수 없습니다. 처음부터 다시 하려면 초기화하세요.</p>}

      {picks && (
        <form onSubmit={save} className="space-y-2">
          {SLOT_NAMES.map((label, i) => (
            <label key={label} className="block text-sm">
              <span className="text-white/70">{label}</span>
              <select
                value={form[i] ?? ""}
                onChange={(e) => setPicks(form.map((v, j) => (j === i ? e.target.value : v)))}
                className={select}
              >
                <option value="">팀 선택</option>
                {list.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {form.length === 4 && form.every(Boolean) && !valid && (
            <p className="text-sm text-red-300">네 자리에 서로 다른 팀을 골라 주세요.</p>
          )}
          <button disabled={locked || !valid} className="w-full rounded-xl bg-brand py-3 font-bold disabled:opacity-40">
            대진 저장
          </button>
        </form>
      )}

      {matches.length > 0 && (
        <button
          disabled={busy || live}
          onClick={reset}
          className="w-full rounded-xl border border-red-500/60 py-2 text-sm text-red-300 disabled:opacity-30"
        >
          토너먼트 초기화
        </button>
      )}
    </section>
  );
}
