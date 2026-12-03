import type { MatchSlot, Team, TugState, TugTotals, WinMetric } from "./types";

/** 토너먼트 경기 이름 */
export const MATCH_LABEL: Record<MatchSlot, string> = {
  sf1: "준결승 1",
  sf2: "준결승 2",
  third: "3·4위전",
  final: "결승",
};

/** 서버가 종료 후 마지막 전송을 받는 시간 (DB의 3초와 같아야 한다) */
export const GRACE_MS = 3000;

export type TugStep =
  | { step: "countdown"; count: number }
  | { step: "running"; leftMs: number; bucket: number }
  | { step: "closing" };

/** 서버 시각 기준으로 지금이 어느 구간인지 */
export function tugStep(round: Pick<TugState, "starts_at" | "ends_at">, now: number, countdown = 3): TugStep {
  const start = Date.parse(round.starts_at);
  const end = Date.parse(round.ends_at);
  // 카운트다운 앞의 전달 여유 시간에는 첫 숫자를 보여 준다.
  if (now < start) return { step: "countdown", count: Math.min(countdown, Math.ceil((start - now) / 1000)) };
  if (now < end) return { step: "running", leftMs: end - now, bucket: Math.floor((now - start) / 1000) };
  return { step: "closing" };
}

export function emptyBuckets(length: number) {
  return Array<number>(length).fill(0);
}

/** 해당 초에 탭 1회를 더한다. 초당 최대치를 넘으면 무시한다. */
export function addTap(buckets: number[], bucket: number, max: number) {
  if (bucket < 0 || bucket >= buckets.length || buckets[bucket] >= max) return false;
  buckets[bucket]++;
  return true;
}

/** 서버에 저장된 누적값과 합친다. (새로고침 후 이어 하기) */
export function mergeBuckets(local: number[], saved: number[] | null) {
  return local.map((value, i) => Math.max(value, saved?.[i] ?? 0));
}

/** 지금 경기(준비·진행 중). 없으면 다음에 할 경기(두 팀이 정해진 첫 대기 경기). */
export function currentMatch<M extends { status: string; team_a: unknown; team_b: unknown }>(matches: M[]) {
  return (
    matches.find((m) => m.status === "ready" || m.status === "running") ??
    matches.find((m) => m.status === "pending" && m.team_a && m.team_b) ??
    null
  );
}

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function teamValue(taps: number, players: number, metric: WinMetric) {
  if (metric === "total") return taps;
  return players > 0 ? taps / players : 0;
}

/** 깃발 위치. -1(왼쪽 팀 쪽 끝) ~ 1(오른쪽 팀 쪽 끝). 차이를 잘 보이게 3배로 확대한다. */
export function ropePosition(t: TugTotals, metric: WinMetric) {
  const a = teamValue(t.a_taps, t.a_players, metric);
  const b = teamValue(t.b_taps, t.b_players, metric);
  if (a + b === 0) return 0;
  return Math.max(-1, Math.min(1, ((b - a) / (a + b)) * 3));
}

/** 현재 위치에서 목표로 다가간다. 프레임 간격과 무관하게 같은 속도로 움직인다. */
export function ropeStep(current: number, target: number, deltaMs: number) {
  return current + (target - current) * (1 - Math.exp(-deltaMs / 220));
}

/** 접전일 때의 흔들림(장면 폭의 %). 차이가 작을수록 크고, 벌어지면 0. */
export function ropeWobble(target: number, timeMs: number) {
  const closeness = Math.max(0, 1 - Math.abs(target) / 0.3);
  return closeness * (Math.sin(timeMs / 45) * 0.7 + Math.sin(timeMs / 23) * 0.35);
}

/** 끝난 뒤 휴대폰에 보여 줄 우리 팀 결과 */
export function tugResult(
  team: Team,
  round: TugState | null,
  revealed: Team | null,
  names: Record<Team, string>,
) {
  // 경기 결과는 그 판의 승자가 우선이다. (우승 팀은 모든 경기가 끝나야 공개된다.)
  const winner = round?.winner_team ?? revealed ?? null;
  const title = winner
    ? winner === team
      ? "우리 팀 승리!"
      : `${names[winner]} 승리`
    : !round
      ? "경기가 중단됐습니다"
      : round.status === "done"
        ? "무승부! 재경기 필요"
        : "집계 중…";
  if (!round) return { title };
  const score = (taps: number, players: number) =>
    round.win_metric === "average" ? `1인당 ${teamValue(taps, players, "average").toFixed(1)}회` : `${taps}회`;
  return {
    title,
    detail: `${names[round.team_a]} ${score(round.a_taps, round.a_players)} : ${names[round.team_b]} ${score(round.b_taps, round.b_players)}`,
  };
}
