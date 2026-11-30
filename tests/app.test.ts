import { describe, expect, it } from "vitest";
import { formatCs, formatDiff, runningDisplay } from "@/games/stopwatch-777/format";
import { safePath } from "@/lib/safe-path";

describe("스탑워치 표시", () => {
  it.each([[0, "0.00"], [776, "7.76"], [777, "7.77"], [778, "7.78"], [1005, "10.05"]])("%i → %s", (cs, text) => {
    expect(formatCs(cs)).toBe(text);
  });

  it("목표와의 차이", () => {
    expect([formatDiff(-1), formatDiff(0), formatDiff(1)]).toEqual(["-0.01", "±0.00", "+0.01"]);
  });

  it("5초부터 숫자를 가린다", () => {
    expect(runningDisplay(4999.9, 5000)).toBe("4.99");
    expect(runningDisplay(5000, 5000)).toBe("?.??");
  });
});

describe("로그인 후 이동 경로", () => {
  it("앱 내부 경로만 허용", () => {
    expect(safePath("/dashboard?game=stopwatch-777")).toBe("/dashboard?game=stopwatch-777");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", undefined, ["/a"]]) {
      expect(safePath(bad)).toBe("/");
    }
  });
});
