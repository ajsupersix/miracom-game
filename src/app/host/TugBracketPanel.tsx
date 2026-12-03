"use client";

import { useState } from "react";
import { useTeamBook } from "@/components/TeamsProvider";
import TugBracket from "@/components/TugBracket";
import { useTugBracket } from "@/hooks/useTugBracket";
import { currentMatch, MATCH_LABEL } from "@/lib/tug";
import type { Team, TugMatch } from "@/lib/types";
import type { Run } from "./run";

const SLOT_NAMES = ["준결승 1 · 왼쪽", "준결승 1 · 오른쪽", "준결승 2 · 왼쪽", "준결승 2 · 오른쪽"];

const STATUS: Record<TugMatch["status"], string> = { pending: "대기", ready: "준비", running: "진행 중", done: "종료" };

/**
 * 줄다리기 토너먼트: 경기 단위 진행과 대진.
 * [다음 경기 준비] → [경기 시작] → (시간이 끝나면 자동 판정) → [다음 경기 준비] …
 * [이 경기 다시 하기]는 지금(또는 방금 끝난) 경기 기록만 지운다. 대진은 첫 경기가 끝나면 바꿀 수 없다.
 */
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
  const current = currentMatch(matches);
  const ready = current?.status === "ready" || current?.status === "running" ? current : null;
  // 다시 하기 대상: 준비·진행 중인 경기, 없으면 가장 최근에 끝난 경기
  const redoTarget = ready ?? [...matches].reverse().find((m) => m.status === "done") ?? null;
  const allDone = matches.length > 0 && matches.every((m) => m.status === "done");
  const locked = busy || live || played;
  const name = (team: Team | null) => (team ? (list.find((t) => t.id === team)?.name ?? team) : "미정");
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

  async function redo() {
    if (!redoTarget) return;
    const label = `${redoTarget.ord}경기 ${MATCH_LABEL[redoTarget.slot]}`;
    if (!window.confirm(`${label} 기록만 지우고 다시 합니다. 다른 경기 기록은 그대로입니다. 계속할까요?`)) return;
    await run("host_tug_redo", { p_slot: redoTarget.slot });
  }

  async function reset() {
    if (!window.confirm("대진과 모든 경기 기록을 지우고 토너먼트를 처음부터 다시 합니다. 계속할까요?")) return;
    await run("host_reset_tug");
  }

  return (
    <section className="space-y-3 rounded-3xl surface p-8">
      <h2 className="text-2xl font-bold">토너먼트 대진</h2>
      {!four && <p className="text-sm text-danger">토너먼트는 팀이 4개일 때만 진행할 수 있습니다.</p>}
      {matches.length > 0 && (
        <>
          <ol className="space-y-2" aria-label="경기 순서">
            {matches.map((m) => {
              const isCurrent = m.slot === current?.slot;
              return (
                <li
                  key={m.slot}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-2 ${isCurrent ? "border-gold bg-gold/10" : "border-white/10"}`}
                >
                  <span className="w-28 shrink-0 font-bold">
                    {m.ord}경기 <span className="text-gold">{MATCH_LABEL[m.slot]}</span>
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {name(m.team_a)} vs {name(m.team_b)}
                    {m.winner_team && <span className="ml-2 text-gold">→ {name(m.winner_team)} 승</span>}
                  </span>
                  <span className={`shrink-0 font-bold ${m.rematch ? "text-danger" : m.status === "done" ? "text-white/65" : "text-success"}`}>
                    {m.rematch ? "재경기 필요" : STATUS[m.status]}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="grid grid-cols-2 gap-3">
            <button
              disabled={busy || live || !!ready || allDone || !current}
              onClick={() => run("host_tug_prepare")}
              className="btn btn-gold min-h-16 text-xl"
            >
              다음 경기 준비
            </button>
            <button
              disabled={busy || live || ready?.status !== "ready"}
              onClick={() => run("host_action", { p_action: "start", p_version: version })}
              className="btn btn-primary min-h-16 text-xl"
            >
              경기 시작 (3-2-1)
            </button>
          </div>
          <p className="text-center text-gold" role="status">
            {live
              ? `${current ? MATCH_LABEL[current.slot] : "경기"} 진행 중 — 시간이 끝나면 자동으로 판정합니다.`
              : allDone
                ? "모든 경기가 끝났습니다. 최종 순위가 확정되어 점수에 반영됐습니다."
                : ready?.rematch
                  ? `${MATCH_LABEL[ready.slot]} 동점 — 「경기 시작」으로 재경기하세요.`
                  : ready
                    ? `${MATCH_LABEL[ready.slot]} 준비 완료 — 「경기 시작」을 누르세요.`
                    : current
                      ? `다음: ${current.ord}경기 ${MATCH_LABEL[current.slot]} — 「다음 경기 준비」를 누르세요.`
                      : "준결승이 끝나야 다음 경기 대진이 정해집니다."}
          </p>
          {redoTarget && (
            <button
              disabled={busy || live}
              onClick={redo}
              className="btn w-full border border-white/30 text-lg"
            >
              이 경기 다시 하기 ({redoTarget.ord}경기 {MATCH_LABEL[redoTarget.slot]})
            </button>
          )}
          <p className="text-sm text-white/65">경기 중단(왼쪽 버튼)은 지금 경기만 무효로 합니다. 다시 「경기 시작」을 누르면 같은 경기를 처음부터 합니다.</p>
        </>
      )}
      <TugBracket bracket={bracket} compact />

      <div className="grid grid-cols-2 gap-3">
        <button
          disabled={locked || !four}
          onClick={draw}
          className="rounded-xl bg-gold py-3 font-bold text-ink disabled:opacity-30"
        >
          랜덤 추첨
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
            <p className="text-sm text-danger">네 자리에 서로 다른 팀을 골라 주세요.</p>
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
          className="w-full rounded-xl border border-danger-line/60 py-2 text-sm text-danger disabled:opacity-30"
        >
          토너먼트 초기화
        </button>
      )}
    </section>
  );
}
