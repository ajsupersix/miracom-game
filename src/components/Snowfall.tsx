"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** 은은하게 내리는 눈. 동작 줄이기 설정이거나 호스트(작업) 화면이면 그리지 않고, 대시보드에서는 적고 흐리게 그린다. */
export default function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);
  const path = usePathname();
  const off = path.startsWith("/host");
  // 프로젝터에서는 점수·정답 숫자를 가리지 않게 적고 흐리게
  const dim = path.startsWith("/dashboard");

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let width = 0;
    let height = 0;
    const resize = () => {
      width = canvas.width = innerWidth;
      height = canvas.height = innerHeight;
    };
    resize();
    addEventListener("resize", resize);

    const flakes = Array.from({ length: Math.min(dim ? 30 : 70, Math.round(innerWidth / (dim ? 40 : 18))) }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.8 + Math.random() * 2,
      speed: 12 + Math.random() * 22, // px/초
      phase: Math.random() * Math.PI * 2,
    }));

    let frame = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(now - last, 100) / 1000;
      last = now;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = dim ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.45)";
      for (const f of flakes) {
        f.y = (f.y + (f.speed * dt) / height) % 1;
        ctx.beginPath();
        ctx.arc(f.x * width + Math.sin(now / 1800 + f.phase) * 12, f.y * height, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("resize", resize);
    };
  }, [off, dim]);

  if (off) return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0" />;
}
