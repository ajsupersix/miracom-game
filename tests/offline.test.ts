import { beforeEach, describe, expect, it } from "vitest";
import { A, B, createDb, GAME } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";

let t: Awaited<ReturnType<typeof createDb>>;
let as: typeof t.as;

type Entry = { team: string; place: number | null; points: number };
const add = async (title: string, description = "") =>
  (await as<{ id: string }>(HOST, "select host_offline_add($1, $2) as id", [title, description]))[0].id;
const setScores = (id: string, entries: Entry[], method: "rank" | "direct", uid = HOST) =>
  as(uid, "select host_offline_set_scores($1, $2, $3)", [id, JSON.stringify(entries), method]);
const totals = async (uid = A) =>
  Object.fromEntries(
    (await as<{ team: string; points: number | null; place: number }>(uid, "select * from get_team_scores()")).map((r) => [
      r.team,
      [r.points, r.place],
    ]),
  );
const stageOrder = async () =>
  (await as<{ id: string; kind: string; title: string }>(A, "select id, kind, title from stages order by sort_order")).map((s) =>
    s.kind === "offline" ? s.title : s.id,
  );
const state = async (uid = HOST) =>
  (await as<{ version: number; stage_id: string; revealed: boolean; scores_hidden: boolean }>(uid, "select * from get_event_state()"))[0];
const act = async (action: string) => as(HOST, "select host_action($1, $2)", [action, (await state()).version]);

// 1위 80, 2위 60 동순위, 4위 25
const RANK: Entry[] = [
  { team: "A", place: 1, points: 80 },
  { team: "B", place: 2, points: 60 },
  { team: "C", place: 2, points: 60 },
  { team: "D", place: 4, points: 25 },
];

beforeEach(async () => {
  t = await createDb();
  ({ as } = t);
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.addUser(B, "비이", "B");
  await t.db.query("insert into admins values ($1)", [HOST]);
});

describe("오프라인 게임 관리", () => {
  it("추가한 게임은 릴레이 뒤, 최종 결과 앞에 순서대로 스테이지가 된다", async () => {
    const body = await add("몸으로 말해요", "몸짓만으로 단어 설명");
    const song = await add("노래 맞히기");
    expect(await stageOrder()).toEqual(["lobby", GAME, "tug-of-war", "relay-draw", "몸으로 말해요", "노래 맞히기", "final"]);

    await as(HOST, "select host_offline_move($1, -1)", [song]);
    expect((await stageOrder()).slice(4, 6)).toEqual(["노래 맞히기", "몸으로 말해요"]);
    await as(HOST, "select host_offline_move($1, -1)", [song]); // 맨 앞이면 그대로
    expect((await stageOrder()).slice(4, 6)).toEqual(["노래 맞히기", "몸으로 말해요"]);

    await as(HOST, "select host_offline_update($1, $2, $3)", [body, "몸으로 말해요 2", ""]);
    expect((await stageOrder())[5]).toBe("몸으로 말해요 2");
    await expect(as(HOST, "select host_offline_update($1, $2, '')", [body, " "])).rejects.toThrow("INVALID_OFFLINE_GAME");

    await as(HOST, "select host_offline_delete($1)", [body]);
    expect(await stageOrder()).toEqual(["lobby", GAME, "tug-of-war", "relay-draw", "노래 맞히기", "final"]);
  });

  it("진행 중인 스테이지나 점수가 있는 게임은 지우지 않는다", async () => {
    const id = await add("몸으로 말해요");
    await t.setStage(`offline-${id}`, "ready");
    await expect(as(HOST, "select host_offline_delete($1)", [id])).rejects.toThrow("OFFLINE_CURRENT");
    await t.setStage("lobby", "ready");
    await setScores(id, RANK, "rank");
    await expect(as(HOST, "select host_offline_delete($1)", [id])).rejects.toThrow("OFFLINE_HAS_SCORES");
  });

  it("관리자가 아니면 아무것도 할 수 없다", async () => {
    const id = await add("몸으로 말해요");
    await expect(as(A, "select host_offline_add('x', '')")).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "select host_offline_delete($1)", [id])).rejects.toThrow("NOT_ADMIN");
    await expect(setScores(id, RANK, "rank", A)).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "select host_offline_cancel($1)", [id])).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "select * from host_offline_log($1)", [id])).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "select host_set_scores_hidden(true)")).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "select host_set_offline_points('{1,2,3,4}')")).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "select * from offline_scores")).rejects.toThrow();
  });
});

describe("오프라인 게임 점수", () => {
  it("순위 입력·직접 입력·수정·취소가 팀 종합에 반영되고 기록이 남는다", async () => {
    const body = await add("몸으로 말해요");
    const song = await add("노래 맞히기");

    await setScores(body, RANK, "rank");
    expect(await totals()).toEqual({ A: [80, 1], B: [60, 2], C: [60, 2], D: [25, 4] });

    // 직접 입력은 순위를 저장하지 않는다.
    await setScores(
      song,
      [
        { team: "A", place: 3, points: 10 },
        { team: "B", place: null, points: 50 },
        { team: "C", place: null, points: 0 },
        { team: "D", place: null, points: -5 },
      ],
      "direct",
    );
    expect(await totals()).toEqual({ A: [90, 2], B: [110, 1], C: [60, 3], D: [20, 4] });
    expect(await as(A, "select place, points from get_offline_scores() where offline_game_id = $1 and team = 'A'", [song])).toEqual([
      { place: null, points: 10 },
    ]);

    // 응원 점수와 함께 합산된다.
    await as(HOST, "select host_give_bonus('D', 50, '응원상')");
    expect((await totals()).D).toEqual([70, 3]);

    // 수정
    await setScores(body, RANK.map((e) => (e.team === "A" ? { ...e, place: 2, points: 60 } : e)), "rank");
    expect(await totals()).toEqual({ A: [70, 2], B: [110, 1], C: [60, 4], D: [70, 2] });

    // 취소
    await as(HOST, "select host_offline_cancel($1)", [body]);
    expect(await totals()).toEqual({ A: [10, 3], B: [50, 1], C: [0, 4], D: [45, 2] });
    await expect(as(HOST, "select host_offline_cancel($1)", [body])).rejects.toThrow("NO_SCORES");

    const log = await as<{ action: string; method: string | null; entries: Entry[] }>(
      HOST,
      "select action, method, entries from host_offline_log($1)",
      [body],
    );
    expect(log.map((l) => l.action)).toEqual(["cancel", "edit", "confirm"]);
    expect(log[2].entries[0]).toEqual({ team: "A", place: 1, points: 80 });
    expect(log[0].entries[0]).toEqual({ team: "A", place: 2, points: 60 });
  });

  it("팀이 빠지거나 값이 잘못되면 저장하지 않는다", async () => {
    const id = await add("몸으로 말해요");
    await expect(setScores(id, RANK.slice(0, 3), "rank")).rejects.toThrow("INVALID_TEAM");
    await expect(setScores(id, [...RANK.slice(0, 3), { team: "A", place: 1, points: 1 }], "rank")).rejects.toThrow("INVALID_TEAM");
    await expect(setScores(id, RANK.map((e) => ({ ...e, place: null })), "rank")).rejects.toThrow("INVALID_POINTS");
    await expect(setScores(id, RANK.map((e) => ({ ...e, points: 5000 })), "direct")).rejects.toThrow("INVALID_POINTS");
    expect(await as(HOST, "select * from host_offline_log($1)", [id])).toEqual([]);
  });
});

describe("점수 가리기 · 최종 결과 발표", () => {
  it("가린 동안 참가자는 순위만 받고, 최종 발표 때 자동으로 풀린다", async () => {
    const id = await add("몸으로 말해요");
    await setScores(id, RANK, "rank");
    await as(HOST, "select host_set_scores_hidden(true)");

    expect(await totals(A)).toEqual({ A: [null, 1], B: [null, 2], C: [null, 2], D: [null, 4] });
    expect(await totals(HOST)).toEqual({ A: [80, 1], B: [60, 2], C: [60, 2], D: [25, 4] });
    expect(await as(A, "select place, points from get_offline_scores() where team = 'A'")).toEqual([{ place: null, points: null }]);
    expect((await state(A)).scores_hidden).toBe(true);

    await t.setStage("final", "ready");
    expect((await state(A)).revealed).toBe(false);
    await expect(as(A, "select host_action('reveal', $1)", [(await state()).version])).rejects.toThrow("NOT_ADMIN");
    await act("reveal");
    expect(await state(A)).toMatchObject({ revealed: true, scores_hidden: false });
    expect((await totals(A)).A).toEqual([80, 1]);
    await expect(act("reveal")).rejects.toThrow("INVALID_ACTION");
  });

  it("전체 초기화는 점수와 기록을 지우고 게임 목록은 남긴다", async () => {
    const id = await add("몸으로 말해요");
    await setScores(id, RANK, "rank");
    await as(HOST, "select host_set_scores_hidden(true)");
    await t.setStage("final", "ready");
    await act("reveal");
    await as(HOST, "select host_set_scores_hidden(true)");

    await as(HOST, "select host_reset_all()");
    expect(await totals()).toEqual({ A: [0, 1], B: [0, 1], C: [0, 1], D: [0, 1] });
    expect(await as(HOST, "select * from host_offline_log($1)", [id])).toEqual([]);
    expect(await state(A)).toMatchObject({ stage_id: "lobby", scores_hidden: false });
    expect(await as(A, "select title from offline_games")).toEqual([{ title: "몸으로 말해요" }]);
    expect((await stageOrder()).includes("몸으로 말해요")).toBe(true);
    // 최종 발표도 다시 할 수 있다.
    await t.setStage("final", "ready");
    expect((await state(A)).revealed).toBe(false);
  });

  it("순위별 점수 설정을 저장한다", async () => {
    await as(HOST, "select host_set_offline_points('{100,70,50,30}')");
    expect(await as(A, "select offline_placement_points from event_settings")).toEqual([
      { offline_placement_points: [100, 70, 50, 30] },
    ]);
    await expect(as(HOST, "select host_set_offline_points('{-1}')")).rejects.toThrow("INVALID_POINTS");
  });
});
