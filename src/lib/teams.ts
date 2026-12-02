import type { Team, TeamScore } from "./types";

// 팀 목록·이름·색·정원은 DB(teams 테이블)에 있으며 useTeams()/useTeamBook()으로 읽는다.

/** 팀명 뒤의 "(으)로". 받침이 없거나 ㄹ이면 "로". 한글이 아니면 "(으)로". */
export function withRo(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}(으)로`;
  const final = code % 28;
  return `${word}${final === 0 || final === 8 ? "로" : "으로"}`;
}

/** 점수가 가장 높은 팀. 공동 1위이거나 아직 점수가 없으면 null. */
export function winnerOf(scores: TeamScore[] | null): Team | null {
  if (!scores?.length) return null;
  const top = Math.max(...scores.map((s) => s.points));
  const leaders = scores.filter((s) => s.points === top);
  return top > 0 && leaders.length === 1 ? leaders[0].team : null;
}

/** 점수 높은 순으로 순위를 매긴다. 동점은 같은 순위이고 표시 순서(order)를 유지한다. */
export function rankTeams(scores: TeamScore[] | null, order: Team[]) {
  const points = (team: Team) => scores?.find((s) => s.team === team)?.points ?? 0;
  const sorted = [...order].sort((a, b) => points(b) - points(a) || order.indexOf(a) - order.indexOf(b));
  return sorted.map((team, i) => {
    const first = sorted.findIndex((t) => points(t) === points(team));
    return { team, points: points(team), rank: first + 1, index: i };
  });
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
