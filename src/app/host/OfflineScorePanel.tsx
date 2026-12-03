"use client";

import { useEffect, useState } from "react";
import TeamName from "@/components/TeamName";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { signed } from "@/lib/bonus";
import { placePoints } from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import type { OfflineEntry, OfflineLog, OfflineScore, Team } from "@/lib/types";
import type { Run } from "./run";

type Method = "rank" | "direct";
const STEP = 5;
const ACTION = { confirm: "확정", edit: "수정", cancel: "취소" };

/**
 * 오프라인 게임 점수 입력. 순위(1~4위, 동순위 허용)를 고르면 순위별 점수가 자동으로 들어가고,
 * 직접 입력은 팀마다 숫자를 넣는다. 확정한 뒤에도 수정·취소할 수 있고 모든 변경은 기록에 남는다.
 */
export default function OfflineScorePanel({
  gameId,
  title,
  version,
  busy,
  run,
}: {
  gameId: string;
  title: string;
  version: number;
  busy: boolean;
  run: Run;
}) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  const [table, setTable] = useState<number[]>([80, 60, 45, 25]);
  const [saved, setSaved] = useState<OfflineScore[] | null>(null);
  const [log, setLog] = useState<OfflineLog[]>([]);
  const [editing, setEditing] = useState(false);
  const [method, setMethod] = useState<Method>("rank");
  const [places, setPlaces] = useState<Record<Team, number | null>>({});
  const [direct, setDirect] = useState<Record<Team, string>>({});

  // 사회자가 점수를 바꾸면 version이 올라가므로 그때 다시 읽는다.
  useEffect(() => {
    let active = true;
    const supabase = createClient();
    void Promise.all([
      supabase.rpc("get_offline_scores"),
      supabase.rpc("host_offline_log", { p_id: gameId }),
      supabase.from("event_settings").select("offline_placement_points").single<{ offline_placement_points: number[] }>(),
    ]).then(([scores, history, settings]) => {
      if (!active) return;
      setSaved(((scores.data ?? []) as OfflineScore[]).filter((s) => s.offline_game_id === gameId));
      setLog((history.data ?? []) as OfflineLog[]);
      if (settings.data) setTable(settings.data.offline_placement_points);
    });
    return () => {
      active = false;
    };
  }, [gameId, version]);

  if (!saved) return null;
  const confirmed = saved.length > 0;
  const showForm = !confirmed || editing;

  const entries: OfflineEntry[] = ids.map((team) =>
    method === "rank"
      ? { team, place: places[team] ?? null, points: places[team] ? placePoints(places[team]!, table) : 0 }
      : { team, place: null, points: Number(direct[team] || 0) },
  );
  const valid =
    method === "rank"
      ? entries.every((e) => e.place !== null)
      : entries.every((e) => Number.isInteger(e.points) && e.points >= -999 && e.points <= 999);

  function startEdit() {
    setMethod(saved!.every((s) => s.place !== null) ? "rank" : "direct");
    setPlaces(Object.fromEntries(saved!.map((s) => [s.team, s.place])));
    setDirect(Object.fromEntries(saved!.map((s) => [s.team, String(s.points ?? 0)])));
    setEditing(true);
  }

  function reset() {
    setEditing(false);
    setPlaces({});
    setDirect({});
  }

  async function submit() {
    const summary = entries.map((e) => `${teams[e.team].name} ${e.points}`).join(", ");
    if (!window.confirm(`${title}: ${summary}\n${confirmed ? "이대로 수정할까요?" : "반영할까요?"}`)) return;
    if (await run("host_offline_set_scores", { p_id: gameId, p_entries: entries, p_method: method })) reset();
  }

  async function cancel() {
    if (!window.confirm(`${title}의 확정 점수를 취소할까요?\n팀 종합 점수에서 빠지고, 취소 기록은 남습니다.`)) return;
    if (await run("host_offline_cancel", { p_id: gameId })) reset();
  }

  const tab = (value: Method, label: string) => (
    <button
      role="tab"
      aria-selected={method === value}
      onClick={() => setMethod(value)}
      className={`min-h-12 flex-1 rounded-xl text-lg font-bold ${method === value ? "bg-gold text-ink" : "border border-white/20 text-white/80"}`}
    >
      {label}
    </button>
  );

  return (
    <section className="space-y-5 rounded-3xl surface p-8" aria-labelledby="offline-score">
      <h2 id="offline-score" className="text-2xl font-bold">
        {title} 점수
        <span className={`ml-3 text-lg ${confirmed ? "text-success" : "text-white/70"}`}>{confirmed ? "확정됨" : "미입력"}</span>
      </h2>

      {confirmed && !editing && (
        <>
          <ul className="space-y-2">
            {ids.map((team) => {
              const row = saved.find((s) => s.team === team);
              return (
                <li key={team} className={`flex items-center gap-4 rounded-2xl border-l-[6px] bg-white/5 py-3 pl-4 pr-5 ${teams[team].border}`}>
                  <div className="min-w-0 flex-1">
                    <TeamName name={teams[team].name} size="1.25rem" className={teams[team].text} />
                  </div>
                  {row?.place && <span className="text-lg text-white/70">{row.place}위</span>}
                  <span className="w-20 text-right text-2xl font-bold tabular-nums">{signed(row?.points ?? 0)}</span>
                </li>
              );
            })}
          </ul>
          <div className="grid grid-cols-2 gap-3">
            <button className="btn btn-ghost min-h-14 text-lg" disabled={busy} onClick={startEdit}>
              수정
            </button>
            <button className="btn btn-danger min-h-14 text-lg" disabled={busy} onClick={cancel}>
              점수 취소
            </button>
          </div>
        </>
      )}

      {showForm && (
        <>
          <div role="tablist" aria-label="입력 방식" className="flex gap-2">
            {tab("rank", "순위 입력")}
            {tab("direct", "직접 입력")}
          </div>
          <ul className="space-y-2">
            {ids.map((team) => (
              <li key={team} className={`space-y-2 rounded-2xl border-l-[6px] bg-white/5 py-3 pl-4 pr-3 ${teams[team].border}`}>
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <TeamName name={teams[team].name} size="1.25rem" className={teams[team].text} />
                  </div>
                  {method === "rank" && (
                    <span className="w-16 text-right text-xl font-bold tabular-nums text-white/80">
                      {places[team] ? signed(placePoints(places[team]!, table)) : "–"}
                    </span>
                  )}
                </div>
                {method === "rank" ? (
                  <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={`${teams[team].name} 순위`}>
                    {ids.map((_, i) => (
                      <button
                        key={i}
                        role="radio"
                        aria-checked={places[team] === i + 1}
                        onClick={() => setPlaces((prev) => ({ ...prev, [team]: i + 1 }))}
                        className={`min-h-12 rounded-xl text-lg font-bold ${
                          places[team] === i + 1 ? "bg-gold text-ink" : "border border-white/20 text-white/80"
                        }`}
                      >
                        {i + 1}위
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      className="btn btn-ghost min-h-12 w-16 text-lg"
                      aria-label={`${teams[team].name} ${STEP}점 빼기`}
                      onClick={() => setDirect((prev) => ({ ...prev, [team]: String(Number(prev[team] || 0) - STEP) }))}
                    >
                      −{STEP}
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={-999}
                      max={999}
                      aria-label={`${teams[team].name} 점수`}
                      value={direct[team] ?? ""}
                      placeholder="0"
                      onChange={(e) => setDirect((prev) => ({ ...prev, [team]: e.target.value }))}
                      className="min-h-12 min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 text-center text-xl font-bold tabular-nums outline-none focus:border-gold"
                    />
                    <button
                      className="btn btn-ghost min-h-12 w-16 text-lg"
                      aria-label={`${teams[team].name} ${STEP}점 더하기`}
                      onClick={() => setDirect((prev) => ({ ...prev, [team]: String(Number(prev[team] || 0) + STEP) }))}
                    >
                      +{STEP}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {method === "rank" && (
            <p className="text-white/70">
              순위별 점수 {table.map((p, i) => `${i + 1}위 ${p}`).join(" · ")} (게임 설정 › 오프라인 게임에서 변경)
            </p>
          )}
          <div className="flex gap-3">
            {editing && (
              <button className="btn btn-ghost min-h-16 flex-1 text-xl" disabled={busy} onClick={reset}>
                수정 그만두기
              </button>
            )}
            <button className="btn btn-gold min-h-16 flex-[2] text-xl" disabled={busy || !valid} onClick={submit}>
              {editing ? "수정 확정" : "점수 확정"}
            </button>
          </div>
        </>
      )}

      {log.length > 0 && (
        <details className="text-base">
          <summary className="cursor-pointer text-white/70">변경 기록 ({log.length}건)</summary>
          <ol className="mt-2 space-y-1">
            {log.map((item) => (
              <li key={item.id} className="rounded-xl bg-white/5 px-3 py-2">
                <span className="tabular-nums text-white/65">
                  {new Date(item.created_at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })}
                </span>{" "}
                <strong className={item.action === "cancel" ? "text-danger" : "text-gold"}>{ACTION[item.action]}</strong>{" "}
                {item.entries.map((e) => `${teams[e.team]?.name ?? e.team} ${e.points}`).join(" · ")}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
