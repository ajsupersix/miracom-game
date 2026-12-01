import type { Team, TeamScore } from "./types";

export const TEAM_IDS: Team[] = ["A", "B"];

/** 팀 색. 팀명과 정원은 DB(teams 테이블)에 있으며 useTeams()로 읽는다. */
export const TEAM_STYLE: Record<Team, { text: string; bg: string; border: string }> = {
  A: { text: "text-team-a", bg: "bg-team-a", border: "border-team-a" },
  B: { text: "text-team-b", bg: "bg-team-b", border: "border-team-b" },
};

/** 팀명 뒤의 "(으)로". 받침이 없거나 ㄹ이면 "로". 한글이 아니면 "(으)로". */
export function withRo(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}(으)로`;
  const final = code % 28;
  return `${word}${final === 0 || final === 8 ? "로" : "으로"}`;
}

/** 점수가 더 높은 팀. 동점이거나 아직 모르면 null. */
export function winnerOf(scores: TeamScore[] | null): Team | null {
  const a = scores?.find((s) => s.team === "A")?.points ?? 0;
  const b = scores?.find((s) => s.team === "B")?.points ?? 0;
  return a > b ? "A" : b > a ? "B" : null;
}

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
