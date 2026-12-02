"use client";

import { useEffect, useState } from "react";
import TeamName from "@/components/TeamName";
import { useTeams } from "@/components/TeamsProvider";
import DrawCanvas from "@/games/relay-draw/DrawCanvas";
import { useRelaySummary } from "@/hooks/useRelaySummary";
import { flattenStrokes, RESULT_LABEL } from "@/lib/relay";
import { createClient } from "@/lib/supabase/client";
import type { RelayDrawing, RelayStroke, RelaySummary } from "@/lib/types";

/** 릴레이 그림 퀴즈 리더보드: 팀별 정답 수와, 라운드마다 완성된 그림("오늘의 명작") */
export default function RelayResults({ live, version }: { live: boolean; version: number }) {
  const summary = useRelaySummary({ pollMs: live ? 3000 : 15000, refreshKey: version });
  const teams = useTeams();

  if (!summary) return <p className="py-10 text-center text-white/70">불러오는 중…</p>;
  return (
    <div className="space-y-6">
      <section aria-label="팀별 결과">
        <ul className="grid grid-cols-2 gap-3">
          {summary.teams.map((t) => (
            <li key={t.team} className={`surface rounded-2xl border-2 p-3 text-center ${teams[t.team].border}`}>
              <TeamName name={teams[t.team].name} size="1rem" className={`text-center ${teams[t.team].text}`} />
              <p className="text-3xl font-bold tabular-nums">{t.correct}문제</p>
              <p className="text-sm text-white/70">
                {t.done}/{summary.rounds_per_team}라운드 · {t.points}점
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-center text-xs text-white/65">정답 1문제 = {summary.points}점. 결과를 공개하면 팀 종합에 반영됩니다.</p>
      </section>
      <Gallery rounds={summary.rounds} />
    </div>
  );
}

function Gallery({ rounds }: { rounds: RelaySummary["rounds"] }) {
  const teams = useTeams();
  const [open, setOpen] = useState<string | null>(null);
  if (rounds.length === 0) {
    return <p className="py-6 text-center text-white/70">아직 끝난 라운드가 없습니다. 그림은 라운드가 끝나면 여기에 모입니다.</p>;
  }
  return (
    <section aria-label="오늘의 명작">
      <h2 className="mb-2 font-bold text-gold">🎨 오늘의 명작</h2>
      <ul className="grid grid-cols-2 gap-3">
        {rounds.map((round) => {
          const expanded = open === round.id;
          return (
            <li key={round.id} className={expanded ? "col-span-2" : ""}>
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : round.id)}
                className="block w-full surface rounded-2xl border border-white/15 p-2 text-left"
              >
                <Thumb id={round.id} />
                <p className="mt-2 flex items-center justify-between gap-2 text-sm">
                  <span className={`flex min-w-0 flex-1 items-baseline gap-1 font-bold ${teams[round.team].text}`}>
                    <TeamName name={teams[round.team].name} size="0.875rem" />
                    <span className="shrink-0">· {round.round_no}차</span>
                  </span>
                  <span className={round.result === "correct" ? "font-bold text-gold" : "text-red-300"}>
                    {RESULT_LABEL[round.result]}
                  </span>
                </p>
                <p className="truncate text-lg font-bold">{round.word}</p>
                {expanded && (
                  <p className="mt-1 text-sm text-white/70">
                    그린 사람 {round.drawers.join(" → ") || "-"} · 정답자 {round.guesser ?? "-"}
                  </p>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 한 라운드의 완성된 그림. 선 데이터를 불러와 같은 캔버스 컴포넌트로 그린다. */
function Thumb({ id }: { id: string }) {
  const [strokes, setStrokes] = useState<RelayStroke[] | null>(null);
  useEffect(() => {
    let active = true;
    void createClient()
      .rpc("rr_strokes", { p_round_id: id })
      .then(({ data }) => {
        if (!active || !data) return;
        const by: Record<number, RelayStroke[]> = {};
        for (const turn of data as RelayDrawing[]) by[turn.seq] = turn.strokes;
        setStrokes(flattenStrokes(by));
      });
    return () => {
      active = false;
    };
  }, [id]);
  return <DrawCanvas strokes={strokes ?? []} label="완성된 그림" className="border-0" />;
}
