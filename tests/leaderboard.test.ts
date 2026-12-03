import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { A, B, createDb, GAME } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";
const A2 = "00000000-0000-0000-0000-0000000000a2";

let t: Awaited<ReturnType<typeof createDb>>;
let db: PGlite;
let as: typeof t.as;

const bracket = () => as(HOST, "select host_set_bracket('A', 'B', 'C', 'D')");
type Row = { rank: number; display_name: string; team: string | null; result_value: number; rank_value: number };
const ranking = (game: string) => as<Row>(A, "select * from get_game_ranking($1)", [game]);
const version = async () => (await as<{ version: number }>(HOST, "select version from event_state"))[0].version;
const act = async (action: string) => as(HOST, "select host_action($1, $2)", [action, await version()]);
const tugResults = async () =>
  (await as<{ r: { winner_team: string | null; bracket: { matches: { slot: string; winner_team: string | null }[] }; rounds: { no: number; status: string; winner_team: string | null; a_taps: number; b_taps: number }[] } }>(
    A, "select get_tug_results('tug-of-war') as r"))[0].r;

/** 기록을 직접 넣는다. rank_value는 목표(777)와의 차이. */
const score = (uid: string, name: string, cs: number, minute: number) =>
  db.query(
    `insert into scores (game_id, user_id, display_name, result_value, rank_value, achieved_at)
     values ($1, $2, $3, $4, abs($4 - 777), '2026-12-19 18:00'::timestamptz + make_interval(mins => $5))`,
    [GAME, uid, name, cs, minute],
  );

beforeEach(async () => {
  t = await createDb();
  ({ db, as } = t);
  // 시간 계산은 15초 기준이다. 운영 설정(0013에서 20초)과 무관하게 고정한다.
  await db.query("update games set config = jsonb_set(config, '{duration_s}', '15') where id = 'tug-of-war'");
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.addUser(A2, "에이둘", "A");
  await t.addUser(B, "비이", "B");
  await db.query("insert into admins values ($1)", [HOST]);
});

describe("순위 기준 설정", () => {
  it("게임마다 기준이 있고 줄다리기는 탭 수가 많은 순이다", async () => {
    const rows = await as<{ id: string; mode: string; rank_by: string }>(A, "select id, mode, rank_by from games order by sort_order");
    expect(rows).toEqual([
      { id: "stopwatch-777", mode: "individual", rank_by: "closest_to_target" },
      { id: "tug-of-war", mode: "team", rank_by: "most_taps" },
      { id: "relay-draw", mode: "team", rank_by: "closest_to_target" }, // 라운드 점수제라 순위 기준은 쓰지 않는다
    ]);
    await expect(db.query("update games set rank_by = '엉뚱한 값'")).rejects.toThrow();
  });
});

describe("개인 순위", () => {
  it("목표와의 차이가 작은 순으로 정렬하고 팀을 붙인다", async () => {
    await score(A, "에이", 790, 1); // 차이 13
    await score(B, "비이", 777, 2); // 차이 0
    await score(A2, "에이둘", 770, 3); // 차이 7
    const rows = await ranking(GAME);
    expect(rows.map((r) => [Number(r.rank), r.display_name, r.team])).toEqual([
      [1, "비이", "B"],
      [2, "에이둘", "A"],
      [3, "에이", "A"],
    ]);
  });

  it("순위 기준을 바꾸면 정렬이 따라간다", async () => {
    await score(A, "에이", 790, 1);
    await score(B, "비이", 777, 2);
    await score(A2, "에이둘", 770, 3);
    await db.query("update games set rank_by = 'most_taps' where id = $1", [GAME]);
    expect((await ranking(GAME)).map((r) => r.display_name)).toEqual(["에이", "비이", "에이둘"]);
    await db.query("update games set rank_by = 'shortest_time' where id = $1", [GAME]);
    expect((await ranking(GAME)).map((r) => r.display_name)).toEqual(["에이둘", "비이", "에이"]);
  });

  it("없는 게임은 빈 목록이다", async () => {
    expect(await ranking("nope")).toEqual([]);
  });
});

describe("줄다리기 결과", () => {
  let round: string;
  const join = (uid: string, r: string) => as(uid, "select tug_join($1)", [r]);
  const submit = (uid: string, r: string, buckets: number[]) => as(uid, "select tug_submit($1, $2)", [r, buckets]);
  const elapse = (seconds: number) =>
    db.query(
      `update tug_rounds set starts_at = clock_timestamp() - make_interval(secs => $1),
         ends_at = clock_timestamp() - make_interval(secs => $1) + make_interval(secs => duration_s)
       where status = 'running'`,
      [seconds],
    );
  const current = async () => (await as<{ id: string }>(HOST, "select (tug_state() ->> 'round_id') as id"))[0].id;

  beforeEach(async () => {
    await t.setStage("tug-of-war", "ready");
    await bracket(); // 준결승1: A vs B, 준결승2: C vs D
    await as(HOST, "select host_tug_prepare()");
    await act("start");
    round = await current();
  });

  it("사람별 탭 수를 합산해 많은 순으로 정렬하고 0탭은 뺀다", async () => {
    for (const uid of [A, A2, B]) await join(uid, round);
    await elapse(5);
    await submit(A, round, [15, 10]);
    await submit(B, round, [15, 15, 5]);
    const rows = await ranking("tug-of-war");
    expect(rows.map((r) => [Number(r.rank), r.display_name, r.team, r.result_value])).toEqual([
      [1, "비이", "B", 35],
      [2, "에이", "A", 25],
    ]);
  });

  it("경기 승자는 끝난 뒤 대진표에 나오고, 우승 팀은 모든 경기가 끝나야 공개된다", async () => {
    for (const uid of [A, B]) await join(uid, round);
    await elapse(5);
    await submit(A, round, [15, 15]);
    await submit(B, round, [5, 5]);
    expect((await tugResults()).winner_team).toBeNull();
    expect((await tugResults()).rounds).toHaveLength(1);
    await elapse(19);
    await as(A, "select tug_finalize($1)", [round]);
    const results = await tugResults();
    expect(results.winner_team).toBeNull(); // 아직 준결승 하나만 끝남
    expect(results.bracket.matches.map((m) => [m.slot, m.winner_team])).toEqual([
      ["sf1", "A"],
      ["sf2", null],
      ["third", null],
      ["final", null],
    ]);
    expect(results.rounds).toMatchObject([{ no: 1, status: "done", winner_team: "A", a_taps: 30, b_taps: 10 }]);
  });

  it("무승부로 다시 한 판을 하면 판별 결과가 남고, 승부가 나면 다음 경기로 넘어간다", async () => {
    for (const uid of [A, B]) await join(uid, round);
    await elapse(19);
    await as(A, "select tug_finalize($1)", [round]); // 0 : 0 무승부
    expect((await tugResults()).winner_team).toBeNull();

    await act("start"); // 동점이라 같은 경기(재경기 필요)가 준비 상태로 남아 있다.
    const second = await current();
    expect(second).not.toBe(round);
    for (const uid of [A, B]) await join(uid, second);
    await elapse(5);
    await submit(B, second, [9, 9]);
    await elapse(19);
    await as(A, "select tug_finalize($1)", [second]);
    let results = await tugResults();
    expect(results.rounds.map((r) => [r.no, r.status, r.winner_team])).toEqual([
      [1, "done", null],
      [2, "done", "B"],
    ]);

    await as(HOST, "select host_tug_prepare()");
    await act("start"); // 준결승1이 끝났으므로 준결승2가 시작된다. 이전 판 기록은 그대로다.
    results = await tugResults();
    expect(results.rounds.map((r) => [r.no, r.status])).toEqual([
      [1, "done"],
      [2, "done"],
      [3, "running"],
    ]);
  });
});

describe("팀 종합", () => {
  it("공개한 게임만 팀별 점수를 돌려주고 합계는 get_team_scores와 같다", async () => {
    await score(A, "에이", 777, 1); // 1위 → A팀 3점 (팀이 정해진 참가자 3명)
    await score(B, "비이", 790, 2); // 2위 → B팀 2점
    expect(await as(A, "select * from get_team_game_scores()")).toEqual([]);

    await t.setStage("stopwatch-777", "live");
    await act("end");
    await act("reveal");
    const rows = await as<{ game_id: string; team: string; points: number }>(A, "select * from get_team_game_scores()");
    expect(rows).toEqual([
      { game_id: GAME, team: "A", points: 3 },
      { game_id: GAME, team: "B", points: 2 },
      { game_id: GAME, team: "C", points: 0 },
      { game_id: GAME, team: "D", points: 0 },
    ]);
    expect(await as(A, "select points from get_team_scores() order by team")).toEqual([
      { points: 3 },
      { points: 2 },
      { points: 0 },
      { points: 0 },
    ]);
  });
});
