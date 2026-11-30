/** 1/100초 정수를 "7.77" 형태로. */
export function formatCs(cs: number): string {
  const abs = Math.abs(Math.trunc(cs));
  return `${cs < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** 목표와의 차이(1/100초) 표시. */
export function formatDiff(diffCs: number): string {
  if (diffCs === 0) return "±0.00";
  return `${diffCs > 0 ? "+" : "-"}${formatCs(Math.abs(diffCs))}`;
}

/** 진행 중 화면 표시. DB와 같이 0.01초 미만은 버리고, 블라인드 시점부터는 숨긴다. */
export function runningDisplay(elapsedMs: number, blindAfterMs: number): string {
  return elapsedMs >= blindAfterMs ? "?.??" : formatCs(Math.floor(elapsedMs / 10));
}
