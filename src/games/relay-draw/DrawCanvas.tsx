"use client";

import { useCallback, useEffect, useRef } from "react";
import { CANVAS_RATIO, drawStrokes, point } from "@/lib/relay";
import type { RelayStroke } from "@/lib/types";

type Props = {
  strokes: RelayStroke[];
  /** 켜면 이 화면에서 그릴 수 있다. (내 차례) 끄면 보기만 한다. */
  enabled?: boolean;
  /** 그린 점들. 좌표는 캔버스 크기 대비 0~1 */
  onPoints?: (strokeId: string, pts: [number, number][]) => void;
  className?: string;
  label?: string;
  /** CSS 너비. 주면 부모 너비 대신 이 값으로 고정하고 높이는 4:3 비율로 따라간다. (대시보드: 영역 안에 맞추기) */
  width?: string;
};

const newStrokeId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * 스케치북 캔버스. 연필 하나(검정, 굵기 고정). 터치와 마우스 모두 pointer events로 받고,
 * touch-action: none으로 그리는 중 스크롤·확대를 막는다. 보기만 할 때도 같은 컴포넌트로 같은 그림을 그린다.
 */
export default function DrawCanvas({ strokes, enabled = false, onPoints, className = "", label = "그림", width }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const strokesRef = useRef(strokes);
  const current = useRef<string | null>(null);
  const frame = useRef(0);

  const paint = useCallback(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    drawStrokes(ctx, el.width, el.height, strokesRef.current);
  }, []);

  const schedule = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(paint);
  }, [paint]);

  // 크기가 바뀌면 해상도를 맞추고 다시 그린다.
  useEffect(() => {
    const box = wrapper.current;
    if (!box) return;
    const fit = () => {
      const el = canvas.current;
      if (!el) return;
      const dpr = window.devicePixelRatio || 1;
      // 화면에 보이는 칸과 같은 크기로 맞춘다. (좌표는 0~1 비율이라 크기가 바뀌어도 같은 그림이 다시 그려진다.)
      el.width = Math.max(Math.round(box.clientWidth * dpr), 1);
      el.height = Math.max(Math.round(box.clientHeight * dpr), 1);
      schedule();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [schedule]);

  useEffect(() => {
    strokesRef.current = strokes;
    schedule();
  }, [strokes, schedule]);

  const toPoint = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.current!.getBoundingClientRect();
    return point((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
  };

  function down(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!enabled || !onPoints) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    current.current = newStrokeId();
    onPoints(current.current, [toPoint(event)]);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!enabled || !onPoints || !current.current) return;
    event.preventDefault();
    // 빠르게 그릴 때 사이의 점도 함께 받는다.
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [];
    const pts = (events.length ? events : [event.nativeEvent]).map(toPoint);
    onPoints(current.current, pts);
  }

  function up() {
    current.current = null;
  }

  // 차례가 끝나 그릴 수 없게 되면 그리던 선도 끝낸다.
  useEffect(() => {
    if (!enabled) current.current = null;
  }, [enabled]);

  return (
    <div
      ref={wrapper}
      className={`relative ${width ? "" : "w-full"} select-none overflow-hidden rounded-2xl border-4 bg-white ${
        enabled ? "border-gold shadow-[0_0_24px_rgba(229,192,123,0.5)]" : "border-white/20"
      } ${className}`}
      style={{ aspectRatio: String(CANVAS_RATIO), width }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        className={`absolute inset-0 size-full ${enabled ? "cursor-crosshair" : ""}`}
        style={{ touchAction: "none", WebkitTouchCallout: "none" }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(event) => event.preventDefault()}
      />
    </div>
  );
}
