"use client";

import { useState } from "react";
import TeamBadge from "@/components/TeamBadge";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { QUICK_POINTS, QUICK_REASONS, signed } from "@/lib/bonus";
import { createClient } from "@/lib/supabase/client";
import type { Team, TeamBonus } from "@/lib/types";

const ERRORS: Record<string, string> = {
  NOT_ADMIN: "관리자 권한이 없습니다.",
  INVALID_POINTS: "점수는 0을 뺀 -100 ~ 100 사이의 정수로 입력해 주세요.",
  INVALID_REASON: "사유는 30자 이내로 입력해 주세요.",
  NO_BONUS: "이미 사라진 내역입니다. 화면을 확인해 주세요.",
};

const time = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

/** 응원(보너스) 점수 지급·취소. 대시보드에 바로 크게 표시된다. */
export default function BonusPanel({ items, compact = false }: { items: TeamBonus[]; compact?: boolean }) {
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const [reason, setReason] = useState("");
  const [custom, setCustom] = useState<Record<Team, string>>({});
  const [busy, setBusy] = useState(false);
  // 진행 화면(compact)에서는 빠른 버튼과 최근 3건만 보이고, 사유·직접 입력·전체 내역은 펼쳐서 쓴다.
  const [more, setMore] = useState(false);
  const simple = compact && !more;
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  async function call(fn: string, args: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    const { error } = await createClient().rpc(fn, args);
    setBusy(false);
    if (error) {
      const code = Object.keys(ERRORS).find((c) => error.message.includes(c));
      setMessage({
        text: code ? ERRORS[code] : "처리하지 못했습니다. 0009 마이그레이션 실행 여부와 네트워크를 확인해 주세요.",
        ok: false,
      });
      return false;
    }
    setMessage({ text: done, ok: true });
    return true;
  }

  async function give(team: Team, points: number) {
    if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 100) {
      return setMessage({ text: ERRORS.INVALID_POINTS, ok: false });
    }
    const why = reason.trim();
    if (!window.confirm(`${teams[team].name}에 ${signed(points)}점${why ? `(${why})` : ""} 줄까요?`)) return;
    if (await call("host_give_bonus", { p_team: team, p_points: points, p_reason: why }, `${teams[team].name}에 ${signed(points)}점을 줬습니다.`)) {
      setCustom((prev) => ({ ...prev, [team]: "" }));
    }
  }

  async function cancel(item: TeamBonus) {
    const text = `${teams[item.team].name} ${signed(item.points)}점${item.reason ? `(${item.reason})` : ""}`;
    if (!window.confirm(`${text} 지급을 취소할까요?\n점수에서 빠지고 내역에는 "취소됨"으로 남습니다.`)) return;
    await call("host_cancel_bonus", { p_id: item.id }, "지급을 취소했습니다.");
  }

  const button = "min-h-14 rounded-2xl border border-white/20 py-3 text-xl font-bold transition active:scale-95 disabled:opacity-40";

  return (
    <section className="space-y-4 rounded-3xl surface p-8">
      <h2 className="text-xl font-bold">👏 응원 점수</h2>

      {compact && (
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="text-lg text-white/70 underline">
          {more ? "접기 ▴" : "사유·직접 입력·전체 내역 ▾"}
        </button>
      )}

      {!simple && (
      <div>
        <label className="block text-sm text-white/70">
          사유 (선택, 30자)
          <input
            value={reason}
            maxLength={30}
            onChange={(e) => setReason(e.target.value)}
            placeholder="직접 입력하거나 아래에서 고르세요"
            className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 outline-none focus:border-gold"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          {QUICK_REASONS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={reason === preset}
              onClick={() => setReason(reason === preset ? "" : preset)}
              className={`rounded-full border px-3 py-1 text-sm ${
                reason === preset ? "border-gold bg-gold text-ink" : "border-white/20 text-white/80"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
      )}

      <div className={`grid gap-3 ${compact ? "" : "sm:grid-cols-2"}`}>
        {TEAM_IDS.map((team) => (
          <div key={team} className={`rounded-2xl border-2 bg-white/5 p-3 ${teams[team].border}`}>
            <p className={`mb-2 text-center font-bold wrap-anywhere ${teams[team].text}`}>{teams[team].name}</p>
            <div className="grid grid-cols-4 gap-2">
              {QUICK_POINTS.map((points) => (
                <button key={points} disabled={busy} onClick={() => give(team, points)} className={`${button} ${points < 0 ? "text-red-300" : ""}`}>
                  {signed(points)}
                </button>
              ))}
            </div>
            {!simple && (
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void give(team, Number(custom[team]));
              }}
            >
              <input
                type="number"
                inputMode="numeric"
                min={-100}
                max={100}
                step={1}
                value={custom[team] ?? ""}
                onChange={(e) => setCustom((prev) => ({ ...prev, [team]: e.target.value }))}
                placeholder="직접 입력"
                aria-label={`${teams[team].name} 점수 직접 입력`}
                className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 outline-none focus:border-gold"
              />
              <button disabled={busy || !custom[team]} className={`${button} px-4`}>
                주기
              </button>
            </form>
            )}
          </div>
        ))}
      </div>

      {message && (
        <p role="status" className={`text-center text-sm ${message.ok ? "text-gold" : "text-red-300"}`}>
          {message.text}
        </p>
      )}

      <div>
        <h3 className="mb-2 text-sm font-bold text-white/70">지급 내역 ({items.filter((i) => !i.cancelled_at).length}건)</h3>
        {items.length === 0 ? (
          <p className="text-sm text-white/65">아직 지급한 응원 점수가 없습니다.</p>
        ) : (
          <ol className="max-h-72 space-y-1 overflow-y-auto">
            {(simple ? items.slice(0, 3) : items).map((item) => (
              <li
                key={item.id}
                className={`flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-sm ${item.cancelled_at ? "opacity-50" : ""}`}
              >
                <span className="tabular-nums text-white/65">{time(item.created_at)}</span>
                <TeamBadge team={item.team} />
                <span className={`min-w-0 flex-1 truncate ${item.cancelled_at ? "line-through" : ""}`}>{item.reason || "사유 없음"}</span>
                <span className={`font-bold tabular-nums ${item.cancelled_at ? "line-through" : ""}`}>{signed(item.points)}</span>
                {item.cancelled_at ? (
                  <span className="w-12 text-center text-xs text-white/70">취소됨</span>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => cancel(item)}
                    className="w-12 rounded-lg border border-red-400/60 py-1 text-xs text-red-300 disabled:opacity-40"
                  >
                    취소
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
