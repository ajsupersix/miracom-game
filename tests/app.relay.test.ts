import { describe, expect, it } from "vitest";
import { appendPoints, flattenStrokes, inTurnWindow, point, pointCount, relayStep, turnsBefore } from "@/lib/relay";
import type { RelayState, RelayTurn } from "@/lib/types";

const T0 = Date.parse("2026-12-08T10:00:00Z");
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString();

const turn = (seq: number, from: number, to: number, status: RelayTurn["status"] = "planned"): RelayTurn => ({
  seq,
  user_id: `u${seq}`,
  name: `참가자${seq}`,
  starts_at: at(from),
  ends_at: at(to),
  status,
});

/** 시작 0초, 3명이 10초씩(0~30초), 답변 30~40초 */
const round = (patch: Partial<RelayState> = {}): RelayState => ({
  round_id: "r",
  version: 1,
  team: "A",
  round_no: 1,
  rounds_per_team: 2,
  status: "running",
  role: "drawer",
  word: null,
  hint: null,
  hint_level: 0,
  draw_s: 10,
  answer_s: 10,
  starts_at: at(0),
  answer_starts_at: at(30),
  answer_ends_at: at(40),
  announce_at: at(-10),
  candidates: [],
  result: null,
  points: 0,
  guesser: { id: "g", name: "정답자" },
  turns: [turn(1, 0, 10), turn(2, 10, 20), turn(3, 20, 30)],
  ...patch,
});
const ms = (seconds: number) => T0 + seconds * 1000;

describe("릴레이 진행 단계 (서버 시각표 기준)", () => {
  it("라운드가 없으면 idle, 시작 전이면 ready, 판정이 끝나면 done", () => {
    expect(relayStep(null, ms(0))).toEqual({ step: "idle" });
    expect(relayStep(round({ status: "ready" }), ms(0))).toEqual({ step: "ready" });
    expect(relayStep(round({ status: "done" }), ms(0))).toEqual({ step: "done" });
  });

  it("시작 전 3초는 3-2-1 카운트다운이다", () => {
    expect(relayStep(round(), ms(-3))).toEqual({ step: "countdown", secondsLeft: 3 });
    expect(relayStep(round(), ms(-2.5))).toEqual({ step: "countdown", secondsLeft: 3 });
    expect(relayStep(round(), ms(-1.2))).toEqual({ step: "countdown", secondsLeft: 2 });
    expect(relayStep(round(), ms(-0.1))).toEqual({ step: "countdown", secondsLeft: 1 });
    // 전달 여유 1초는 3으로 묶는다.
    expect(relayStep(round(), ms(-4))).toEqual({ step: "countdown", secondsLeft: 3 });
  });

  it("시간이 되면 자동으로 다음 사람 차례로 넘어간다", () => {
    const first = relayStep(round(), ms(0));
    expect(first).toMatchObject({ step: "drawing", total: 3, leftMs: 10000, durationMs: 10000 });
    expect(first.step === "drawing" && first.turn.seq).toBe(1);
    const second = relayStep(round(), ms(10));
    expect(second.step === "drawing" && second.turn.seq).toBe(2);
    const third = relayStep(round(), ms(29.9));
    expect(third.step === "drawing" && third.turn.seq).toBe(3);
  });

  it("마지막 사람이 끝나면 답변 시간, 그 뒤에는 사회자 판정을 기다린다", () => {
    expect(relayStep(round(), ms(30))).toEqual({ step: "answering", leftMs: 10000, durationMs: 10000 });
    expect(relayStep(round(), ms(35))).toMatchObject({ step: "answering", leftMs: 5000 });
    expect(relayStep(round(), ms(40))).toEqual({ step: "judging" });
  });

  it("건너뛴 차례는 지나가고 다음 사람이 바로 이어진다", () => {
    const skipped = round({ turns: [turn(1, 0, 4, "skipped"), turn(2, 4, 14), turn(3, 14, 24)] });
    const step = relayStep(skipped, ms(5));
    expect(step.step === "drawing" && step.turn.seq).toBe(2);
  });
});

describe("내 차례까지", () => {
  it("앞에 남은 사람 수를 센다", () => {
    expect(turnsBefore(round(), "u3", ms(0))).toBe(2);
    expect(turnsBefore(round(), "u3", ms(12))).toBe(1);
    expect(turnsBefore(round(), "u3", ms(21))).toBe(0);
  });

  it("내 차례가 끝났거나 순서에 없으면 null", () => {
    expect(turnsBefore(round(), "u1", ms(11))).toBeNull();
    expect(turnsBefore(round(), "누구", ms(0))).toBeNull();
    expect(turnsBefore(round({ turns: [turn(1, 0, 4, "skipped")] }), "u1", ms(1))).toBeNull();
  });
});

describe("그림 데이터", () => {
  it("좌표를 0~1로 제한하고 소수 4자리로 줄인다", () => {
    expect(point(-0.2, 1.4)).toEqual([0, 1]);
    expect(point(0.123456, 0.987654)).toEqual([0.1235, 0.9877]);
  });

  it("같은 id의 선은 이어 붙이고 새 id는 새 선이 된다", () => {
    let strokes = appendPoints([], "a", [[0, 0]]);
    strokes = appendPoints(strokes, "a", [[0.1, 0.1], [0.2, 0.2]]);
    strokes = appendPoints(strokes, "b", [[0.5, 0.5]]);
    expect(strokes).toEqual([
      { id: "a", pts: [[0, 0], [0.1, 0.1], [0.2, 0.2]] },
      { id: "b", pts: [[0.5, 0.5]] },
    ]);
    expect(pointCount(strokes)).toBe(4);
  });

  it("앞사람의 그림 위에 이어서 쌓이도록 차례 순서로 합친다", () => {
    const merged = flattenStrokes({
      2: [{ id: "x", pts: [[0, 0]] }],
      1: [{ id: "y", pts: [[1, 1]] }],
    });
    expect(merged.map((s) => s.id)).toEqual(["y", "x"]);
  });

  it("받을 수 있는 시간대는 차례 시작 직전부터 끝난 직후까지", () => {
    const t = turn(1, 0, 10);
    expect(inTurnWindow(t, ms(-0.4))).toBe(true);
    expect(inTurnWindow(t, ms(-2))).toBe(false);
    expect(inTurnWindow(t, ms(11))).toBe(true);
    expect(inTurnWindow(t, ms(12))).toBe(false);
    expect(inTurnWindow(undefined, ms(0))).toBe(false);
  });
});
