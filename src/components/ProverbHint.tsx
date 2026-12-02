import type { RelayHint } from "@/lib/types";

/**
 * 속담 힌트: 띄어쓰기 기준 글자 수를 ○로 보여 준다. 예) "고래 싸움에 새우 등 터진다" → "○○ ○○○ ○○ ○ ○○○"
 * 2단계에서는 각 덩어리의 첫 글자를 채운다. 예) "고○ 싸○○ 새○ 등 터○○"
 * 서버가 제시어 전체를 주지 않고 글자 수와 첫 글자만 주므로, 이 컴포넌트는 정답을 알 수 없다.
 */
export default function ProverbHint({ hint, big = false }: { hint: RelayHint | null; big?: boolean }) {
  if (!hint) return null;
  const text = hint.words.map((w) => (w.first ?? "○") + "○".repeat(Math.max(w.len - (w.first ? 1 : 0), 0)));
  const count = hint.words.reduce((n, w) => n + w.len, 0);
  return (
    <div
      role="group"
      aria-label={`힌트: ${hint.words.length}덩어리, 모두 ${count}글자${hint.level >= 2 ? ", 첫 글자 공개" : ""}`}
      className={`flex flex-wrap justify-center ${big ? "gap-x-[2.4cqh] gap-y-[0.6cqh]" : "gap-x-4 gap-y-1"}`}
    >
      {text.map((chunk, i) => (
        <span
          key={i}
          aria-hidden
          className={`font-bold tabular-nums ${big ? "text-[5.6cqh] tracking-[0.35em]" : "text-2xl tracking-[0.25em]"}`}
        >
          {[...chunk].map((ch, j) => (
            <span key={j} className={ch === "○" ? "text-white/55" : "text-gold"}>
              {ch}
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}
