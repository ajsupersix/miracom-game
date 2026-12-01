import type { Team, TeamScore } from "./types";

/** 점수가 더 높은 팀. 동점이거나 아직 모르면 null. */
export function winnerOf(scores: TeamScore[] | null): Team | null {
  const a = scores?.find((s) => s.team === "A")?.points ?? 0;
  const b = scores?.find((s) => s.team === "B")?.points ?? 0;
  return a > b ? "A" : b > a ? "B" : null;
}

export const TEAMS: Record<Team, { name: string; text: string; bg: string; border: string }> = {
  A: { name: "A팀", text: "text-team-a", bg: "bg-team-a", border: "border-team-a" },
  B: { name: "B팀", text: "text-team-b", bg: "bg-team-b", border: "border-team-b" },
};

/** 줄바꿈·쉼표·공백으로 구분한 목록에서 이메일을 뽑는다. "이름 <a@b.com>" 형태도 허용. */
export function parseEmails(text: string) {
  const emails = new Set<string>();
  const invalid: string[] = [];
  for (const token of text.split(/[\s,;<>()]+/)) {
    if (!token.includes("@")) continue;
    if (/^[^@]+@[^@]+\.[^@]+$/.test(token)) emails.add(token.toLowerCase());
    else invalid.push(token);
  }
  return { emails: [...emails], invalid };
}
