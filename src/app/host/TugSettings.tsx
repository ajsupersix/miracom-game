"use client";

import { useState } from "react";
import type { Game, WinMetric } from "@/lib/types";
import type { Run } from "./run";

/** 줄다리기 판정 방식(1인당 평균/팀 합계). 다음에 시작하는 판부터 적용된다. */
export default function TugSettings({ game, live, busy, run }: { game: Game; live: boolean; busy: boolean; run: Run }) {
  const [metric, setMetric] = useState<WinMetric>(game.config.win_metric ?? "average");

  async function choose(next: WinMetric) {
    if (await run("host_set_tug_metric", { p_metric: next })) setMetric(next);
  }

  return (
    <section className="space-y-3 rounded-3xl surface p-8">
      <h2 className="text-2xl font-bold">줄다리기 판정 방식</h2>
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            ["average", "1인당 평균"],
            ["total", "팀 합계"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            aria-pressed={metric === value}
            disabled={busy || live}
            onClick={() => choose(value)}
            className={`min-h-16 rounded-2xl border text-xl font-bold disabled:opacity-60 ${
              metric === value ? "border-gold bg-gold text-ink" : "border-white/20"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-sm text-white/65">다음에 시작하는 판부터 적용됩니다. 평균은 게임 화면을 연 팀원 전체로 나눕니다.</p>
    </section>
  );
}
