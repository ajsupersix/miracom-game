"use client";

import { useLayoutEffect, useState } from "react";

/** 대형 화면의 설계 기준 크기. 이 크기에서 스크롤 없이 한 화면에 맞게 만든다. */
export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

/**
 * 1920×1080(16:9) 고정 무대. 창 크기에 맞춰 비율을 유지한 채 줄이거나 키우고, 남는 부분은 레터박스로 둔다.
 * 안쪽은 설계 크기 그대로라 `p-20`(80px) 같은 일반 단위를 쓸 수 있고, `cqh`도 그대로 쓸 수 있다. (1cqh = 10.8px)
 */
export default function StageFrame({ children }: { children: React.ReactNode }) {
  const [scale, setScale] = useState(0);

  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / STAGE_WIDTH, window.innerHeight / STAGE_HEIGHT));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  return (
    <main className="fixed inset-0 flex items-center justify-center overflow-hidden">
      <div
        data-stage
        className="@container-size relative shrink-0"
        style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `scale(${scale})`, visibility: scale ? "visible" : "hidden" }}
      >
        {children}
      </div>
    </main>
  );
}
