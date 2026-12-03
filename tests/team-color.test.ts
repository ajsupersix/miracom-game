import { describe, expect, it } from "vitest";
import { readableTeamText, textOnTeam } from "@/lib/teams";

describe("팀 색 대비 보정", () => {
  it("밝은 색은 그대로 둔다", () => {
    expect(readableTeamText("#e5c07b")).toBe("#e5c07b");
    expect(readableTeamText("#ffffff")).toBe("#ffffff");
  });
  it("어두운 색은 흰색을 섞어 밝힌다", () => {
    const fixed = readableTeamText("#007dc5");
    expect(fixed).not.toBe("#007dc5");
    expect(fixed).toMatch(/^#[0-9a-f]{6}$/);
    expect(readableTeamText("#000000")).not.toBe("#000000");
  });
  it("팀 색 바탕 위 글자는 대비가 큰 쪽을 고른다", () => {
    expect(textOnTeam("#ffe600")).toBe("#1d1d1d");
    expect(textOnTeam("#7fd858")).toBe("#1d1d1d");
    expect(textOnTeam("#0a1633")).toBe("#ffffff");
    expect(textOnTeam("#d32f2f")).toBe("#ffffff");
  });
});
