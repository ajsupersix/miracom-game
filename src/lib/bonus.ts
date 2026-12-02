import type { Team, TeamBonus } from "./types";

/** 지급 때 고르는 빠른 점수와 자주 쓰는 사유 */
export const QUICK_POINTS = [5, 10, 20, -5];
export const QUICK_REASONS = ["응원상", "단합상", "베스트 드레서", "매너상"];

export const signed = (points: number) => (points > 0 ? `+${points}` : String(points));

/** 취소하지 않은 응원 점수의 팀별 합계 */
export function bonusTotals(items: TeamBonus[]): Record<Team, number> {
  const total: Record<Team, number> = { A: 0, B: 0 };
  for (const item of items) if (!item.cancelled_at) total[item.team] += item.points;
  return total;
}

/** 사유별 팀 합계. 사유가 없으면 "기타". 먼저 지급한 사유가 앞에 온다. */
export function bonusByReason(items: TeamBonus[]) {
  const groups = new Map<string, { reason: string; A: number; B: number; count: number }>();
  for (const item of [...items].reverse()) {
    if (item.cancelled_at) continue;
    const reason = item.reason || "기타";
    const group = groups.get(reason) ?? { reason, A: 0, B: 0, count: 0 };
    group[item.team] += item.points;
    group.count++;
    groups.set(reason, group);
  }
  return [...groups.values()];
}
