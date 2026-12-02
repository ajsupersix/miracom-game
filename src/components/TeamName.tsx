"use client";

import { useLayoutEffect, useRef, useState } from "react";

/** 한 줄에 들어가지 않으면 이 순서로 글자를 줄여 본다. */
const STEPS = [1, 0.85, 0.72, 0.62];

/** 칸의 너비를 알 수 없는 곳(표 머리글 등)에서 쓰는, 글자 수에 따른 고정 축소 비율 */
const scaleFor = (length: number) => (length <= 4 ? 1 : length <= 6 ? 0.88 : length <= 8 ? 0.76 : 0.66);

type Props = {
  name: string;
  /** 기준 글자 크기. CSS 길이를 그대로 쓴다. 예) "3.8cqh", "4.5cqw", "1rem" */
  size: string;
  className?: string;
  /**
   * true(기본): 칸 너비를 재서 한 줄에 들어가는 가장 큰 단계를 고른다. 가장 작은 단계로도 넘치면 두 줄로 나눈다.
   * false: 칸 너비를 알 수 없는 표 안에서 쓴다. 글자 수에 따라 줄이고, 넘치면 두 줄로 나눈다.
   */
  measure?: boolean;
};

/**
 * 팀 이름 표시. 이름이 최대 10자여도 옆의 배지·점수와 겹치지 않고, 말줄임(…)으로 잘리지 않는다.
 *   1) 한 줄이 기본  2) 부족하면 글자를 단계적으로 줄임  3) 그래도 넘치면 두 줄까지
 * 부모가 너비를 정해 줘야 한다. (flex 안이라면 `min-w-0 flex-1` 같은 칸에 두기)
 */
export default function TeamName({ name, size, className = "", measure = true }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ step: 0, wrap: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !measure) return;
    const run = () => {
      const overflow = () => el.scrollWidth > el.clientWidth + 1;
      let step = STEPS.length - 1;
      el.style.whiteSpace = "nowrap";
      for (let i = 0; i < STEPS.length; i++) {
        el.style.fontSize = `calc(${size} * ${STEPS[i]})`;
        if (!overflow()) {
          step = i;
          break;
        }
      }
      const wrap = step === STEPS.length - 1 && overflow();
      el.style.fontSize = `calc(${size} * ${STEPS[step]})`;
      el.style.whiteSpace = wrap ? "normal" : "nowrap";
      setFit((prev) => (prev.step === step && prev.wrap === wrap ? prev : { step, wrap }));
    };
    run();
    const observer = new ResizeObserver(run);
    observer.observe(el);
    void document.fonts?.ready.then(run);
    return () => observer.disconnect();
  }, [name, size, measure]);

  const scale = measure ? STEPS[fit.step] : scaleFor([...name].length);
  const wrap = measure ? fit.wrap : true;
  return (
    <span
      ref={ref}
      data-team-name
      className={`block min-w-0 max-w-full font-bold leading-tight ${wrap ? "wrap-anywhere" : "whitespace-nowrap"} ${className}`}
      style={{ fontSize: `calc(${size} * ${scale})` }}
    >
      {name}
    </span>
  );
}
