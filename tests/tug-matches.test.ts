// 줄다리기 토너먼트를 경기 단위로 진행: 4팀 × 5명 = 가짜 참가자 20명으로 처음부터 끝까지 돌려 본다.
import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";
const TEAMS = ["A", "B", "C", "D"] as const;
type TeamId = (typeof TEAMS)[number];
/** 팀마다 5명: 00000000-...-0000000a0001 형식 */
const members = Object.fromEntries(
  TEAMS.map((t, ti) => [t, [1, 2, 3, 4, 5].map((n) => `00000000-0000-0000-0000-0000000${ti + 1}000${n}`)]),
) as Record<TeamId, string[]>;

type Match = {
  slot: string;
  team_a: string | null;
  team_b: string | null;
  status: string;
  winner_team: string | null;
  loser_team: string | null;
  rematch: boolean;
};

let t: Awaited<ReturnType<typeof createDb>>;
let db: PGlite;
let as: typeof t.as;

const version = async () => (await as<{ version: number }>(HOST, "select version from event_state"))[0].version;
const act = async (action: string) => as(HOST, "select host_action($1, $2)", [action, await version()]);
const prepare = () => as(HOST, "select host_tug_prepare()");
const redo = (slot: string) => as(HOST, "select host_tug_redo($1)", [slot]);
const state = async () => (await as<{ s: { round_id: string; match_slot: string } }>(HOST, "select tug_state() as s"))[0].s;
const matches = async () =>
  (await as<{ b: { matches: Match[] } }>(HOST, "select get_tug_bracket() as b"))[0].b.matches;
const match = async (slot: string) => (await matches()).find((m) => m.slot === slot)!;
const placements = async () =>
  (await as<{ b: { placements: { place: number; team: string }[] } }>(HOST, "select get_tug_bracket() as b"))[0].b.placements;
const scores = async () =>
  Object.fromEntries(
    (await as<{ team: string; points: number }>(HOST, "select * from get_team_scores()")).map((r) => [r.team, r.points]),
  );
const phase = async () => (await as<{ phase: string }>(HOST, "select phase from event_state"))[0].phase;
const elapse = (seconds: number) =>
  db.query(
    `update tug_rounds set starts_at = clock_timestamp() - make_interval(secs => $1),
       ends_at = clock_timestamp() - make_interval(secs => $1) + make_interval(secs => duration_s)
     where status = 'running'`,
    [seconds],
  );
/** 경기 진행 기록: 슬롯별 판 수(지워지면 안 된다) */
const roundsBySlot = async () =>
  Object.fromEntries(
    (await db.query<{ match_slot: string; n: number }>(
      "select match_slot, count(*)::int as n from tug_rounds where status = 'done' group by match_slot",
    )).rows.map((r) => [r.match_slot, r.n]),
  );

/**
 * 준비 → 시작 → 두 팀 10명이 연타(초당 tapsA / tapsB, 처음 2초) → 마감 → 판정.
 * 경기 팀이 아닌 사람은 참여할 수 없는지도 확인한다.
 */
async function play(tapsA: number, tapsB: number, { skipPrepare = false } = {}) {
  if (!skipPrepare) await prepare();
  await act("start");
  const s = await state();
  const m = await match(s.match_slot);
  const [a, b] = [m.team_a as TeamId, m.team_b as TeamId];
  const outsider = TEAMS.find((x) => x !== a && x !== b)!;
  await expect(as(members[outsider][0], "select tug_join($1)", [s.round_id])).rejects.toThrow();
  for (const uid of [...members[a], ...members[b]]) await as(uid, "select tug_join($1)", [s.round_id]);
  await elapse(5);
  for (const uid of members[a]) await as(uid, "select tug_submit($1, $2)", [s.round_id, [tapsA, tapsA]]);
  for (const uid of members[b]) await as(uid, "select tug_submit($1, $2)", [s.round_id, [tapsB, tapsB]]);
  await elapse(19);
  await as(members[a][0], "select tug_finalize($1)", [s.round_id]);
  return s.match_slot;
}

beforeEach(async () => {
  t = await createDb();
  ({ db, as } = t);
  await db.query("update games set config = jsonb_set(config, '{duration_s}', '15') where id = 'tug-of-war'");
  await t.addUser(HOST, "사회자");
  await db.query("insert into admins values ($1)", [HOST]);
  for (const team of TEAMS) for (const [i, uid] of members[team].entries()) await t.addUser(uid, `${team}${i + 1}`, team);
  await t.setStage("tug-of-war", "ready");
  await as(HOST, "select host_set_bracket('A', 'B', 'C', 'D')"); // 준결승1 A:B, 준결승2 C:D
});

describe("줄다리기 경기 단위 진행 (20명)", () => {
  it("4경기를 순서대로 진행하고 대진·최종 순위·배점이 맞다", async () => {
    const log: string[] = [];
    const record = async (slot: string) => {
      const m = await match(slot);
      const [r] = (
        await db.query<{ t: { a_taps: number; a_players: number; b_taps: number; b_players: number } }>(
          "select tug_totals(id) as t from tug_rounds where match_slot = $1 and status = 'done'",
          [slot],
        )
      ).rows;
      const { a_taps, a_players, b_taps, b_players } = r.t;
      log.push(`${slot}: ${m.team_a} ${a_taps}탭/${a_players}명 vs ${m.team_b} ${b_taps}탭/${b_players}명 → 승 ${m.winner_team}`);
    };

    // 1경기 준결승 1: A(초당 10) vs B(초당 6) → A 승
    expect(await play(10, 6)).toBe("sf1");
    await record("sf1");
    expect(await phase()).toBe("ended");
    // 3·4위전·결승의 한쪽 자리가 자동으로 채워진다.
    expect(await match("third")).toMatchObject({ team_a: "B", team_b: null, status: "pending" });
    expect(await match("final")).toMatchObject({ team_a: "A", team_b: null, status: "pending" });

    // 준비 없이 시작하면 지난 경기가 다시 열리지 않고 막힌다.
    await expect(act("start")).rejects.toThrow("MATCH_NOT_READY");

    // 2경기 준결승 2: C(5) vs D(9) → D 승
    expect(await play(5, 9)).toBe("sf2");
    await record("sf2");
    expect(await match("third")).toMatchObject({ team_a: "B", team_b: "C" });
    expect(await match("final")).toMatchObject({ team_a: "A", team_b: "D" });

    // 3경기 3·4위전: B(8) vs C(7) → B 승. 순위는 결승 전까지 없다.
    expect(await play(8, 7)).toBe("third");
    await record("third");
    expect(await placements()).toEqual([]);
    expect(await scores()).toEqual({ A: 0, B: 0, C: 0, D: 0 });

    // 4경기 결승: A(12) vs D(11) → A 우승
    expect(await play(12, 11)).toBe("final");
    await record("final");

    expect(await placements()).toEqual([
      { place: 1, team: "A" },
      { place: 2, team: "D" },
      { place: 3, team: "B" },
      { place: 4, team: "C" },
    ]);
    expect(await scores()).toEqual({ A: 80, D: 60, B: 45, C: 25 });
    expect(await as(HOST, "select revealed, winner_team from get_event_state()")).toEqual([{ revealed: true, winner_team: "A" }]);
    // 경기 기록은 경기마다 하나씩 모두 남아 있다.
    expect(await roundsBySlot()).toEqual({ sf1: 1, sf2: 1, third: 1, final: 1 });
    await expect(prepare()).rejects.toThrow("TOURNAMENT_DONE");

    console.log(["[20명 시뮬레이션]", ...log, `최종 순위 1A 2D 3B 4C, 배점 ${JSON.stringify(await scores())}`].join("\n"));
  });

  it("경기 중단 후 재개하면 지금 경기만 다시 하고 지난 경기 기록은 그대로다", async () => {
    await play(10, 6); // sf1 A 승
    await prepare();
    await act("start"); // sf2 시작
    await act("end"); // 마감 전 중단 → sf2만 무효
    expect(await match("sf2")).toMatchObject({ status: "ready" });
    expect(await match("sf1")).toMatchObject({ status: "done", winner_team: "A" });
    expect(await play(5, 9, { skipPrepare: true })).toBe("sf2"); // 재개: 같은 경기
    expect(await roundsBySlot()).toEqual({ sf1: 1, sf2: 1 });
  });

  it("동점: 합계가 같으면 1인당 평균으로, 그래도 같으면 재경기 필요", async () => {
    await act("end").catch(() => {});
    await as(HOST, "select host_set_tug_metric('total')");

    // 합계 동점, 인원 차이: A 5명 합계 20, B 4명 합계 20 → B 1인당 5 > A 4 → B 승
    await prepare();
    await act("start");
    const s = await state();
    for (const uid of members.A) await as(uid, "select tug_join($1)", [s.round_id]);
    for (const uid of members.B.slice(0, 4)) await as(uid, "select tug_join($1)", [s.round_id]);
    await elapse(5);
    for (const uid of members.A) await as(uid, "select tug_submit($1, $2)", [s.round_id, [2, 2]]);
    for (const uid of members.B.slice(0, 4)) await as(uid, "select tug_submit($1, $2)", [s.round_id, [5, 0]]);
    await elapse(19);
    await as(HOST, "select tug_finalize($1)", [s.round_id]);
    expect(await match("sf1")).toMatchObject({ status: "done", winner_team: "B" });

    // 완전 동점 → 재경기 필요. 다음 경기로 넘어가지 않는다.
    expect(await play(7, 7)).toBe("sf2");
    expect(await match("sf2")).toMatchObject({ status: "ready", rematch: true, winner_team: null });
    await expect(prepare()).rejects.toThrow("MATCH_NOT_DONE");
    // 다시 시작하면 같은 경기
    expect(await play(7, 8, { skipPrepare: true })).toBe("sf2");
    expect(await match("sf2")).toMatchObject({ status: "done", winner_team: "D", rematch: false });
  });

  it("이 경기 다시 하기: 그 경기 기록만 지우고, 이미 진행한 다음 경기가 있으면 막는다", async () => {
    await play(10, 6); // sf1 A
    await play(5, 9); // sf2 D
    await expect(as(members.A[0], "select host_tug_redo('sf1')")).rejects.toThrow("NOT_ADMIN");

    // 준결승 1 다시 하기: 3·4위전·결승의 A·B 자리가 비고, 준결승 2 기록은 남는다.
    await redo("sf1");
    expect(await match("sf1")).toMatchObject({ status: "ready", winner_team: null });
    expect(await match("third")).toMatchObject({ team_a: null, team_b: "C", status: "pending" });
    expect(await match("final")).toMatchObject({ team_a: null, team_b: "D", status: "pending" });
    expect(await roundsBySlot()).toEqual({ sf2: 1 });
    expect(await phase()).toBe("ready");

    expect(await play(3, 9, { skipPrepare: true })).toBe("sf1"); // 이번엔 B 승
    expect(await match("final")).toMatchObject({ team_a: "B", team_b: "D" });

    await play(8, 7); // third A vs C → A
    await expect(redo("sf1")).rejects.toThrow("LATER_MATCH_PLAYED");
    await play(12, 11); // final B vs D → B 우승
    expect(await scores()).toEqual({ B: 80, D: 60, A: 45, C: 25 });

    // 결승 다시 하기: 순위와 배점이 취소되고 결승만 다시 한다.
    await redo("final");
    expect(await placements()).toEqual([]);
    expect(await scores()).toEqual({ A: 0, B: 0, C: 0, D: 0 });
    expect(await roundsBySlot()).toEqual({ sf1: 1, sf2: 1, third: 1 });
    await play(1, 9, { skipPrepare: true }); // 이번엔 D 우승
    expect(await scores()).toEqual({ D: 80, B: 60, A: 45, C: 25 });
  });
});
