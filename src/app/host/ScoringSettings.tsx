"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ScoringSettings as Settings } from "@/lib/types";
import type { Run } from "./run";

type Draft = { tug: string[]; top: string };

const ORDINAL = (i: number) => `${i + 1}위`;

/** 배점 설정: 줄다리기 최종 순위별 점수와 개인전 1등 점수. 저장하면 점수판이 바로 다시 계산된다. */
export default function ScoringSettings({
  busy,
  run,
  only,
}: {
  busy: boolean;
  run: Run;
  /** 한쪽 항목만 보여 준다. (저장은 두 값을 함께 한다) */
  only?: "tug" | "individual";
}) {
  const [saved, setSaved] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    let active = true;
    void createClient()
      .from("event_settings")
      .select("tug_placement_points, individual_top_points")
      .single()
      .then(({ data }) => active && data && setSaved(data as Settings));
    return () => {
      active = false;
    };
  }, []);

  if (!saved) return null;
  const values: Draft = draft ?? {
    tug: saved.tug_placement_points.map(String),
    top: saved.individual_top_points === null ? "" : String(saved.individual_top_points),
  };
  const tug = values.tug.map(Number);
  const top = values.top === "" ? null : Number(values.top);
  const valid =
    values.tug.every((v) => v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 1000) &&
    (top === null || (Number.isInteger(top) && top >= 1 && top <= 1000));
  const total = tug.reduce((a, b) => a + b, 0);
  const input = "mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-3 font-bold outline-none focus:border-gold";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    if (await run("host_set_scoring", { p_tug_points: tug, p_individual_top: top })) {
      setSaved({ tug_placement_points: tug, individual_top_points: top });
      setDraft(null);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-3xl surface p-8">
      <h2 className="text-xl font-bold">
        {only === "tug" ? "줄다리기 순위별 배점" : only === "individual" ? "개인전 배점 방식" : "배점 설정"}
      </h2>
      {only !== "individual" && (
      <fieldset className="space-y-1">
        <legend className="text-sm text-white/70">줄다리기 최종 순위별 점수 (합계 {total}점)</legend>
        <div className="grid grid-cols-4 gap-2">
          {values.tug.map((value, i) => (
            <label key={i} className="block text-center text-sm">
              <span className="text-gold">{ORDINAL(i)}</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={1000}
                value={value}
                onChange={(e) => setDraft({ ...values, tug: values.tug.map((v, j) => (j === i ? e.target.value : v)) })}
                className={input}
              />
            </label>
          ))}
        </div>
      </fieldset>
      )}
      {only !== "tug" && (
      <label className="block text-sm">
        <span className="text-white/70">개인전 1등 점수 (비워 두면 팀이 정해진 참가자 수 N점, 2등은 1점씩 낮게)</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={1000}
          placeholder="참가자 수"
          value={values.top}
          onChange={(e) => setDraft({ ...values, top: e.target.value })}
          className={input}
        />
      </label>
      )}
      <button disabled={busy || !draft || !valid} className="w-full rounded-xl bg-brand py-3 font-bold disabled:opacity-40">
        저장
      </button>
    </form>
  );
}
