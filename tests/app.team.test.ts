import { describe, expect, it } from "vitest";
import { parseEmails, rankTeams, winnerOf, withRo } from "@/lib/teams";
import { addTap, emptyBuckets, mergeBuckets, ropePosition, ropeStep, ropeWobble, tugResult, tugStep } from "@/lib/tug";

describe("이메일 목록", () => {
  it("여러 구분 기호를 처리하고 소문자·중복 제거한다", () => {
    expect(parseEmails("A@x.com, b@x.com\n홍길동 <a@x.com>; bad@x")).toEqual({
      emails: ["a@x.com", "b@x.com"],
      invalid: ["bad@x"],
    });
  });

  it("동점이면 우승 팀이 없다", () => {
    expect(winnerOf([{ team: "A", points: 30 }, { team: "B", points: 49 }])).toBe("B");
    expect(winnerOf([{ team: "A", points: 0 }, { team: "B", points: 0 }])).toBeNull();
  });

  it("4팀 중 최고 점수 팀이 우승이고 공동 1위면 없다", () => {
    const scores = [
      { team: "A", points: 80 },
      { team: "B", points: 95 },
      { team: "C", points: 95 },
      { team: "D", points: 10 },
    ];
    expect(winnerOf(scores)).toBeNull();
    expect(winnerOf([...scores.slice(0, 1), { team: "B", points: 96 }, ...scores.slice(2)])).toBe("B");
  });

  it("순위는 점수 순이고 동점은 같은 순위로 표시 순서를 유지한다", () => {
    const scores = [
      { team: "A", points: 20 },
      { team: "B", points: 50 },
      { team: "C", points: 50 },
      { team: "D", points: 35 },
    ];
    expect(rankTeams(scores, ["A", "B", "C", "D"]).map((r) => [r.team, r.rank])).toEqual([
      ["B", 1],
      ["C", 1],
      ["D", 3],
      ["A", 4],
    ]);
  });

  it("점수를 가린 동안에는 서버 순위(place)로 정렬하고 우승 팀을 정하지 않는다", () => {
    const hidden = [
      { team: "A", points: null, place: 3 },
      { team: "B", points: null, place: 1 },
      { team: "C", points: null, place: 1 },
      { team: "D", points: null, place: 4 },
    ];
    expect(rankTeams(hidden, ["A", "B", "C", "D"]).map((r) => [r.team, r.rank, r.points])).toEqual([
      ["B", 1, null],
      ["C", 1, null],
      ["A", 3, null],
      ["D", 4, null],
    ]);
    expect(winnerOf(hidden)).toBeNull();
  });
});

describe("팀명 조사", () => {
  it.each([["불꽃", "불꽃으로"], ["파도", "파도로"], ["하늘", "하늘로"], ["A팀", "A팀으로"], ["Team B", "Team B(으)로"]])(
    "%s",
    (name, expected) => expect(withRo(name)).toBe(expected),
  );
});

describe("줄다리기 계산", () => {
  const round = { starts_at: "2026-12-20T00:00:10Z", ends_at: "2026-12-20T00:00:25Z" };
  const at = (seconds: number) => Date.parse("2026-12-20T00:00:00Z") + seconds * 1000;

  it("서버 시각으로 구간을 정한다", () => {
    expect(tugStep(round, at(6))).toEqual({ step: "countdown", count: 3 });
    expect(tugStep(round, at(9.5))).toEqual({ step: "countdown", count: 1 });
    expect(tugStep(round, at(10))).toEqual({ step: "running", leftMs: 15000, bucket: 0 });
    expect(tugStep(round, at(24.9))).toMatchObject({ bucket: 14 });
    expect(tugStep(round, at(25))).toEqual({ step: "closing" });
  });

  it("초당 최대치를 넘는 탭은 세지 않고 저장된 값과 합친다", () => {
    const buckets = emptyBuckets(2);
    expect([addTap(buckets, 0, 1), addTap(buckets, 0, 1), addTap(buckets, 2, 1)]).toEqual([true, false, false]);
    expect(mergeBuckets(buckets, [0, 4])).toEqual([1, 4]);
  });

  it("깃발은 목표를 부드럽게 따라가고 접전에서만 흔들린다", () => {
    const next = ropeStep(0, 1, 16);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(0.2);
    expect(ropeStep(0, 1, 2000)).toBeCloseTo(1, 2);
    expect(ropeWobble(0, 100)).not.toBe(0);
    expect(Math.abs(ropeWobble(0.5, 100))).toBe(0);
  });

  it("휴대폰의 팀 결과 문구", () => {
    const names = { A: "불꽃", B: "파도", C: "바람", D: "숲" };
    expect(tugResult("A", null, "A", names).title).toBe("우리 팀 승리!");
    expect(tugResult("A", null, "B", names).title).toBe("파도 승리");
    expect(tugResult("A", null, null, names).title).toBe("경기가 중단됐습니다");
  });

  it("깃발은 우세한 팀 쪽으로 움직인다", () => {
    const totals = { round_id: "r", match_slot: "sf1" as const, team_a: "A", team_b: "B", a_taps: 40, a_players: 4, b_taps: 30, b_players: 2 };
    expect(ropePosition(totals, "total")).toBeLessThan(0);
    expect(ropePosition(totals, "average")).toBeGreaterThan(0);
    expect(ropePosition({ ...totals, a_taps: 0, b_taps: 0 }, "total")).toBe(0);
    expect(ropePosition({ ...totals, b_taps: 0 }, "total")).toBe(-1);
  });
});

describe("점수 가리기 (화면)", () => {
  it("가리면 숫자를 지우고 팀 순위는 남긴다. 오프라인 게임별 순위는 지운다", async () => {
    const { maskScores } = await import("@/lib/offline");
    expect(maskScores([{ team: "A", points: 80, place: 1 }], true)).toEqual([{ team: "A", points: null, place: 1 }]);
    expect(maskScores([{ offline_game_id: "g", team: "A", points: 80, place: 1 }], true)).toEqual([
      { offline_game_id: "g", team: "A", points: null, place: null },
    ]);
    const rows = [{ team: "A", points: 80, place: 1 }];
    expect(maskScores(rows, false)).toBe(rows);
  });
});
