"use client";

import { useState } from "react";
import { isHttpsUrl, pickEventText, type EventInfo, type EventText } from "@/lib/event-info";
import { createClient } from "@/lib/supabase/client";

const ERRORS: Record<string, string> = {
  NOT_ADMIN: "관리자 권한이 없습니다.",
  INVALID_URL: "지도 링크는 https:// 로 시작해야 합니다.",
  INVALID_INFO: "입력 길이를 확인해 주세요.",
};

const URL_FIELDS = [
  ["naver_url", "네이버지도 공유 링크"],
  ["kakao_url", "카카오맵 공유 링크"],
  ["tmap_url", "티맵 공유 링크"],
] as const;

const input = "w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 outline-none focus:border-gold";

/** 환영 메시지·행사 정보·지도 링크 편집. 저장하면 /welcome과 참가자 화면에 바로 반영된다. (대시보드에는 나오지 않는다.) */
export default function EventInfoPanel({ initial }: { initial: EventInfo }) {
  const [form, setForm] = useState<EventText>(() => pickEventText(initial));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const set = (key: keyof EventText) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
    setMessage(null);
  };
  const badUrl = URL_FIELDS.find(([key]) => !isHttpsUrl(form[key].trim()));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (badUrl) return setMessage({ text: `${badUrl[1]}는 https:// 로 시작해야 합니다.`, ok: false });
    setSaving(true);
    const { error } = await createClient().rpc("host_set_event_info", {
      p_welcome: form.welcome_message,
      p_event_at: form.event_at,
      p_venue: form.venue,
      p_address: form.address,
      p_notes: form.notes,
      p_naver_url: form.naver_url,
      p_kakao_url: form.kakao_url,
      p_tmap_url: form.tmap_url,
    });
    setSaving(false);
    if (error) {
      const code = Object.keys(ERRORS).find((c) => error.message.includes(c));
      return setMessage({
        text: code ? ERRORS[code] : "저장하지 못했습니다. 0007 마이그레이션 실행 여부와 네트워크를 확인해 주세요.",
        ok: false,
      });
    }
    setForm((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v.trim()])) as EventText);
    setMessage({ text: "저장했습니다. 화면에 바로 반영됩니다.", ok: true });
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-2xl border border-white/15 surface p-4">
      <h2 className="font-bold">환영 메시지 · 행사 정보</h2>
      <label className="block text-sm text-white/70">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          환영 메시지 (여러 줄, 200자)
          <span className="text-xs text-gold">웰컴 페이지·참가자 화면에만 표시됩니다 (대시보드 제외)</span>
        </span>
        <textarea rows={3} maxLength={200} value={form.welcome_message} onChange={set("welcome_message")} className={`${input} mt-1`} />
      </label>
      <label className="block text-sm text-white/70">
        일시
        <input maxLength={100} value={form.event_at} onChange={set("event_at")} placeholder="2026년 12월 19일(금) 18:30" className={`${input} mt-1`} />
      </label>
      <label className="block text-sm text-white/70">
        장소명
        <input maxLength={100} value={form.venue} onChange={set("venue")} className={`${input} mt-1`} />
      </label>
      <label className="block text-sm text-white/70">
        주소
        <input maxLength={200} value={form.address} onChange={set("address")} className={`${input} mt-1`} />
      </label>
      <label className="block text-sm text-white/70">
        참고 사항 (주차, 드레스코드 등. 비우면 숨김)
        <textarea rows={3} maxLength={500} value={form.notes} onChange={set("notes")} className={`${input} mt-1`} />
      </label>
      {URL_FIELDS.map(([key, label]) => (
        <label key={key} className="block text-sm text-white/70">
          {label} (비우면 버튼 숨김)
          <input
            type="url"
            inputMode="url"
            maxLength={500}
            value={form[key]}
            onChange={set(key)}
            placeholder="https://"
            aria-invalid={!isHttpsUrl(form[key].trim())}
            className={`${input} mt-1 aria-[invalid=true]:border-red-400`}
          />
        </label>
      ))}
      <button disabled={saving} className="w-full rounded-2xl bg-gold py-3 font-bold text-ink transition active:scale-[0.98] disabled:opacity-40">
        {saving ? "저장 중…" : "저장"}
      </button>
      {message && (
        <p role="status" className={`text-center text-sm ${message.ok ? "text-gold" : "text-red-300"}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}
