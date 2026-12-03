import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { A, B, createDb } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";
const A2 = "00000000-0000-0000-0000-0000000000a2";
const C1 = "00000000-0000-0000-0000-0000000000c1";
const D1 = "00000000-0000-0000-0000-0000000000d1";

let t: Awaited<ReturnType<typeof createDb>>;
let db: PGlite;
let as: typeof t.as;

type Tug = {
  round_id: string;
  status: string;
  winner_team: string | null;
  a_taps: number;
  a_players: number;
  b_taps: number;
  my_buckets: number[] | null;
};

const tug = async (uid = HOST) => (await as<{ s: Tug | null }>(uid, "select tug_state() as s"))[0].s!;
const version = async () => (await as<{ version: number }>(HOST, "select version from event_state"))[0].version;
const act = async (action: string) => as(HOST, "select host_action($1, $2)", [action, await version()]);
const join = (uid: string, round: string) => as(uid, "select tug_join($1)", [round]);
const submit = async (uid: string, round: string, buckets: number[]) =>
  (await as<{ n: number }>(uid, "select tug_submit($1, $2) as n", [round, buckets]))[0].n;
/** 판이 시작된 지 seconds초가 지난 것처럼 만든다. */
const elapse = (seconds: number) =>
  db.query(
    `update tug_rounds set starts_at = clock_timestamp() - make_interval(secs => $1),
       ends_at = clock_timestamp() - make_interval(secs => $1) + make_interval(secs => duration_s)`,
    [seconds],
  );
const finalize = (round: string) => as(A, "select tug_finalize($1)", [round]);
/** [다음 경기 준비] */
const prepare = () => as(HOST, "select host_tug_prepare()");
const full = (n: number) => Array<number>(15).fill(n);

let round: string;

beforeEach(async () => {
  t = await createDb();
  ({ db, as } = t);
  // 시간 계산은 15초 기준이다. 운영 설정(0013에서 20초)과 무관하게 고정한다.
  await db.query("update games set config = jsonb_set(config, '{duration_s}', '15') where id = 'tug-of-war'");
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.addUser(A2, "에이둘", "A");
  await t.addUser(B, "비이", "B");
  await t.addUser(C1, "씨이", "C");
  await t.addUser(D1, "디이", "D");
  await db.query("insert into admins values ($1)", [HOST]);
  await t.setStage("tug-of-war", "ready");
  await as(HOST, "select host_set_bracket('A', 'B', 'C', 'D')"); // 준결승1 A:B, 준결승2 C:D
  await prepare();
  await act("start");
  round = (await tug()).round_id;
});

describe("줄다리기 탭 제출", () => {
  it("시작 시각은 서버가 4초 뒤로 정하고 15초간 진행한다", async () => {
    const { rows } = await db.query<{ lead: number; length: number }>(
      `select round(extract(epoch from starts_at - clock_timestamp()))::int as lead,
              extract(epoch from ends_at - starts_at)::int as length from tug_rounds`,
    );
    expect(rows).toEqual([{ lead: 4, length: 15 }]);
  });

  it("시작 전의 탭은 무시한다", async () => {
    await join(A, round);
    expect(await submit(A, round, full(10))).toBe(0);
  });

  it("초당 최대치를 넘거나 아직 오지 않은 시간의 탭은 무시한다", async () => {
    await join(A, round);
    await elapse(2.2); // 1~3번째 칸까지 열림
    expect(await submit(A, round, full(100))).toBe(45);
  });

  it("누적값을 다시 보내거나 작은 값을 보내도 두 번 세거나 줄지 않는다", async () => {
    await join(A, round);
    await elapse(5);
    expect(await submit(A, round, [5, 5])).toBe(10);
    expect(await submit(A, round, [5, 5])).toBe(10);
    expect(await submit(A, round, [1, 7, -3])).toBe(12);
    expect((await tug(A)).my_buckets?.slice(0, 3)).toEqual([5, 7, 0]);
  });

  it("종료 3초 뒤에는 받지 않는다", async () => {
    await join(A, round);
    await elapse(17);
    expect(await submit(A, round, [3])).toBe(3);
    await elapse(19);
    await expect(submit(A, round, [9])).rejects.toThrow("ROUND_CLOSED");
  });

  it("팀이 없거나 참여하지 않으면 제출할 수 없고 직접 쓸 수 없다", async () => {
    await expect(join(HOST, round)).rejects.toThrow("TEAM_REQUIRED");
    await expect(join(C1, round)).rejects.toThrow("NOT_IN_MATCH"); // 경기에 나오지 않는 팀
    await expect(submit(A, round, [1])).rejects.toThrow("NOT_JOINED");
    await expect(as(A, "update tug_players set taps = 999")).rejects.toThrow(/permission denied/);
    await expect(as(A, "select tug_broadcast($1)", [round])).rejects.toThrow(/permission denied/);
    await expect(as(A, "insert into realtime.messages values ('tug', 'broadcast', 'totals', '{}')")).rejects.toThrow(
      /row-level security/,
    );
  });

  it("합계를 비공개 채널로 방송한다", async () => {
    await join(A, round);
    const { rows } = await db.query<{ payload: { a_players: number } }>(
      "select payload from realtime.messages where topic = 'tug'",
    );
    expect(rows[0].payload.a_players).toBe(1);
  });
});

describe("줄다리기 판정", () => {
  /** A팀 2명(30, 0), B팀 1명(20) */
  async function playRound() {
    for (const uid of [A, A2, B]) await join(uid, round);
    await elapse(5);
    await submit(A, round, [15, 15]);
    await submit(B, round, [10, 10]);
    await elapse(19);
  }

  it("마감 전에는 집계하지 않는다", async () => {
    await expect(finalize(round)).rejects.toThrow("TOO_EARLY");
  });

  it("마감 1초 뒤 상태를 조회하면 서버가 바로 판정하고 다음 경기를 준비할 수 있다", async () => {
    await playRound();
    expect(await tug()).toMatchObject({ status: "done", winner_team: "B" });
    expect(await as(A, "select phase from get_event_state()")).toEqual([{ phase: "ended" }]);
    await prepare(); // 준결승 2 준비
  });

  it("평균 방식: 참여 인원(0번 포함) 1인당 탭 수로 비교한다", async () => {
    await playRound();
    await finalize(round);
    await finalize(round); // 반복 호출해도 같다.
    expect(await tug()).toMatchObject({ status: "done", winner_team: "B", a_taps: 30, a_players: 2, b_taps: 20 });
    // 준결승 하나가 끝났을 뿐이므로 최종 결과는 아직 공개되지 않고 점수도 없다.
    expect(await as(A, "select phase, revealed, winner_team from get_event_state()")).toEqual([
      { phase: "ended", revealed: false, winner_team: null },
    ]);
    expect(await as(A, "select points from get_team_scores() order by team")).toEqual([
      { points: 0 },
      { points: 0 },
      { points: 0 },
      { points: 0 },
    ]);
  });

  it("합계 방식", async () => {
    await act("end");
    await as(HOST, "select host_set_tug_metric('total')");
    await act("start");
    round = (await tug()).round_id;
    await playRound();
    await finalize(round);
    expect((await tug()).winner_team).toBe("A");
  });

  it("동점은 공개하지 않는다", async () => {
    await join(A, round);
    await join(B, round);
    await elapse(19);
    await finalize(round);
    expect(await as(A, "select phase, revealed, winner_team from get_event_state()")).toEqual([
      { phase: "ended", revealed: false, winner_team: null },
    ]);
  });

  it("마감 전에 종료하면 그 판은 무효이고 같은 경기를 다시 시작한다", async () => {
    await act("end");
    expect(await tug()).toBeNull();
    await act("start");
    const again = (await tug()).round_id;
    expect(again).not.toBe(round);
    expect((await db.query("select match_slot from tug_rounds where id = $1", [again])).rows).toEqual([
      { match_slot: "sf1" },
    ]);
  });

  it("전체 초기화는 판 기록도 지운다", async () => {
    await join(A, round);
    await as(HOST, "select host_reset_all()");
    expect((await db.query("select 1 from tug_players")).rows).toHaveLength(0);
  });
});

describe("토너먼트", () => {
  /** 현재 경기에서 winner 쪽이 이기도록 두 사람이 연타하고 마감한다. */
  async function playMatch(winner: string, loser: string) {
    const r = (await tug()).round_id;
    await join(winner, r);
    await join(loser, r);
    await elapse(5);
    await submit(winner, r, [15, 15]);
    await submit(loser, r, [1, 1]);
    await elapse(19);
    await finalize(r);
  }
  const scores = async () =>
    (await as<{ team: string; points: number }>(A, "select * from get_team_scores()")).map((r) => [r.team, r.points]);
  const bracket = async () =>
    (await as<{ b: { matches: { slot: string; team_a: string | null; team_b: string | null; status: string }[]; placements: { place: number; team: string }[] } }>(
      A, "select get_tug_bracket() as b"))[0].b;

  it("준결승 → 3·4위전 → 결승 순서로 진행하고 최종 순위대로 점수를 준다", async () => {
    await playMatch(A, B); // 준결승1: A 승
    expect((await bracket()).matches.map((m) => [m.slot, m.team_a, m.team_b])).toEqual([
      ["sf1", "A", "B"],
      ["sf2", "C", "D"],
      ["third", "B", null],
      ["final", "A", null],
    ]);
    await prepare();
    await act("start");
    await playMatch(C1, D1); // 준결승2: C 승
    await prepare();
    await act("start");
    await playMatch(B, D1); // 3·4위전 (B vs D): B 승
    expect((await bracket()).placements).toEqual([]); // 결승 전에는 순위가 없다.
    expect(await scores()).toEqual([["A", 0], ["B", 0], ["C", 0], ["D", 0]]);
    await prepare();
    await act("start");
    await playMatch(C1, A); // 결승 (A vs C): C 승

    expect((await bracket()).placements).toEqual([
      { place: 1, team: "C" },
      { place: 2, team: "A" },
      { place: 3, team: "B" },
      { place: 4, team: "D" },
    ]);
    expect(await as(A, "select phase, revealed, winner_team from get_event_state()")).toEqual([
      { phase: "ended", revealed: true, winner_team: "C" },
    ]);
    expect(await scores()).toEqual([["A", 60], ["B", 45], ["C", 80], ["D", 25]]);
    await expect(act("start")).rejects.toThrow("TOURNAMENT_DONE");
    await expect(prepare()).rejects.toThrow("TOURNAMENT_DONE");

    // 배점은 설정으로 바꾼다.
    await as(HOST, "select host_set_scoring('{10,5,3,1}', null)");
    expect(await scores()).toEqual([["A", 5], ["B", 3], ["C", 10], ["D", 1]]);
  });

  it("대진은 추첨하거나 직접 정하고, 경기가 시작되면 바꿀 수 없다", async () => {
    await act("end");
    await as(HOST, "select host_draw_bracket()");
    const b = await bracket();
    expect(b.matches.slice(0, 2).flatMap((m) => [m.team_a, m.team_b]).sort()).toEqual(["A", "B", "C", "D"]);
    await expect(as(A, "select host_draw_bracket()")).rejects.toThrow("NOT_ADMIN");
    await expect(as(HOST, "select host_set_bracket('A', 'A', 'C', 'D')")).rejects.toThrow("INVALID_TEAM");
    await expect(act("start")).rejects.toThrow("MATCH_NOT_READY"); // [다음 경기 준비]를 먼저 눌러야 한다.
    await prepare();
    await act("start");
    await expect(as(HOST, "select host_draw_bracket()")).rejects.toThrow("STAGE_LIVE");
    await act("end");
    await as(HOST, "select host_set_bracket('D', 'C', 'B', 'A')");
    expect((await bracket()).matches[0]).toMatchObject({ team_a: "D", team_b: "C" });
    await as(HOST, "select host_reset_tug()");
    expect((await bracket()).matches).toEqual([]);
  });
});

describe("줄다리기 기본 시간", () => {
  it("마이그레이션 적용 후 기본 경기 시간은 20초다", async () => {
    const fresh = await createDb();
    const { rows } = await fresh.db.query<{ s: number }>(
      "select (config ->> 'duration_s')::int as s from games where id = 'tug-of-war'",
    );
    expect(rows[0].s).toBe(20);
  });
});
