"use client";

import { useEffect, useRef, useState } from "react";

const DURATION_MS = 1200;

/** 값이 바뀌면 이전 값에서 새 값까지 숫자가 올라가거나 내려간다. 값이 없으면 "–". */
export default function CountUp({ value, className }: { value: number | null | undefined; className?: string }) {
  const [shown, setShown] = useState<number | null>(value ?? null);
  const current = useRef<number | null>(value ?? null);

  useEffect(() => {
    if (value == null) return;
    // 처음 값이 들어올 때와 움직임 줄이기 설정에서는 바로 바꾼다.
    const instant =
      current.current === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : DURATION_MS;
    const from = current.current ?? value;
    const start = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = instant === 0 ? 1 : Math.min((now - start) / instant, 1);
      const next = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
      current.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span className={className}>{shown ?? "–"}</span>;
}
