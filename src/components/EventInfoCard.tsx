"use client";

import { useEffect, useRef, useState } from "react";
import { isHttpsUrl, MAP_LINKS, type EventInfo } from "@/lib/event-info";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 일부 앱 안의 브라우저는 클립보드 API를 막는다.
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      return document.execCommand("copy");
    } finally {
      area.remove();
    }
  }
}

/** 일시·장소·주소·참고 사항·길찾기. 비어 있는 항목은 숨긴다. */
export default function EventInfoCard({ info }: { info: EventInfo }) {
  const [toast, setToast] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const rows = [
    { label: "일시", value: info.event_at },
    { label: "장소", value: info.venue },
  ].filter((row) => row.value);
  const links = MAP_LINKS.filter((link) => info[link.key] && isHttpsUrl(info[link.key]));
  if (rows.length === 0 && !info.address && !info.notes && links.length === 0) return null;

  async function copy() {
    setToast((await copyText(info.address)) ? "주소를 복사했습니다." : "복사하지 못했습니다. 주소를 길게 눌러 복사해 주세요.");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 2200);
  }

  return (
    <section className="w-full rounded-3xl border border-gold/40 surface p-5 text-left" aria-label="행사 정보">
      <dl className="space-y-3">
        {rows.map((row) => (
          <div key={row.label} className="flex gap-4">
            <dt className="w-10 shrink-0 text-gold">{row.label}</dt>
            <dd className="min-w-0 flex-1 font-bold wrap-anywhere">{row.value}</dd>
          </div>
        ))}
        {info.address && (
          <div className="flex gap-4">
            <dt className="w-10 shrink-0 text-gold">주소</dt>
            <dd className="min-w-0 flex-1">
              <p className="wrap-anywhere">{info.address}</p>
              <button
                type="button"
                onClick={copy}
                className="mt-2 inline-flex min-h-12 items-center rounded-full border border-gold/60 px-5 text-sm text-gold transition active:scale-96"
              >
                주소 복사
              </button>
            </dd>
          </div>
        )}
        {info.notes && (
          <div className="flex gap-4">
            <dt className="w-10 shrink-0 text-gold">참고</dt>
            <dd className="min-w-0 flex-1 whitespace-pre-line text-white/80 wrap-anywhere">{info.notes}</dd>
          </div>
        )}
      </dl>

      {links.length > 0 && (
        <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
          {links.map((link) => (
            <a
              key={link.key}
              href={info[link.key]}
              target="_blank"
              rel="noopener noreferrer"
              className="surface inline-flex min-h-12 items-center justify-center gap-2 rounded-xl font-bold transition active:scale-96"
            >
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: link.dot }} />
              {link.label}
            </a>
          ))}
        </div>
      )}

      <p
        role="status"
        className={`pointer-events-none fixed inset-x-0 bottom-6 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-black/80 px-5 py-3 text-sm text-white shadow-lg transition ${
          toast ? "opacity-100" : "opacity-0"
        }`}
      >
        {toast}
      </p>
    </section>
  );
}
