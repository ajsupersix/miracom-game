import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { A, B, createDb, GAME } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";
const NEW = "00000000-0000-0000-0000-00000000000c";

let t: Awaited<ReturnType<typeof createDb>>;
let db: PGlite;
let as: typeof t.as;

type State = { stage_id: string; phase: string; revealed: boolean; winner_team: string | null; version: number };

const state = async (uid = HOST) => (await as<State>(uid, "select * from get_event_state()"))[0];
const act = async (action: string, uid = HOST) =>
  as(uid, "select host_action($1, $2)", [action, (await state()).version]);
const scores = async () =>
  Object.fromEntries(
    (await as<{ team: string; points: number }>(A, "select * from get_team_scores()")).map((r) => [r.team, r.points]),
  );
const start = async (uid: string) =>
  (await as<{ attempt_id: string }>(uid, "select * from start_attempt($1)", [GAME]))[0].attempt_id;
const stop = (uid: string, id: string, ms: number) => as(uid, "select * from stop_attempt($1, $2)", [id, ms]);
async function play(uid: string, ms: number) {
  const id = await start(uid);
  await db.query("update attempts set started_at = clock_timestamp() - make_interval(secs => $2) where id = $1", [
    id,
    (ms + 100) / 1000,
  ]);
  await stop(uid, id, ms);
}

beforeEach(async () => {
  t = await createDb();
  ({ db, as } = t);
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.addUser(B, "비이", "B");
  await db.query("insert into admin_emails values ('00f0@test.dev')");
});

describe("스테이지 진행", () => {
  it("대기에서 최종 결과까지 순서대로 이동한다", async () => {
    expect(await state()).toMatchObject({ stage_id: "lobby", phase: "ready" });
    await act("next");
    expect(await state()).toMatchObject({ stage_id: GAME, phase: "ready" });
    await act("start");
    await expect(act("next")).rejects.toThrow("STAGE_LIVE");
    await act("end");
    await act("reveal");
    expect(await state()).toMatchObject({ phase: "ended", revealed: true });
    await act("next");
    await act("next");
    await act("next");
    expect((await state()).stage_id).toBe("final");
    await expect(act("next")).rejects.toThrow("NO_STAGE");
    await act("prev");
    await act("prev");
    await act("prev");
    // 돌아간 스테이지는 종료·공개 상태를 유지한다.
    expect(await state()).toMatchObject({ stage_id: GAME, phase: "ended", revealed: true });
  });

  it("같은 버전으로 두 번 누르면 한 번만 처리한다", async () => {
    const { version } = await state();
    await as(HOST, "select host_action('next', $1)", [version]);
    await expect(as(HOST, "select host_action('next', $1)", [version])).rejects.toThrow("STALE_STATE");
    expect((await state()).stage_id).toBe(GAME);
  });

  it("관리자만 조작할 수 있고 상태를 직접 고칠 수 없다", async () => {
    await expect(act("next", A)).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "select host_reset_all()")).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "update event_state set phase = 'live'")).rejects.toThrow(/permission denied/);
    await expect(as(A, "select * from stage_runs")).rejects.toThrow(/permission denied/);
    await expect(as(A, "select on_event_reset()")).rejects.toThrow(/permission denied/);
    await expect(as(A, "select tug_decide(gen_random_uuid())")).rejects.toThrow(/permission denied/);
  });

  it("확인되지 않은 이메일은 관리자가 아니다", async () => {
    await db.query("update auth.users set email_confirmed_at = null where id = $1", [HOST]);
    await expect(act("next")).rejects.toThrow("NOT_ADMIN");
  });
});

describe("기록 제출 제한", () => {
  it("진행 중일 때만 시작할 수 있다", async () => {
    await expect(start(A)).rejects.toThrow("GAME_CLOSED");
    await act("next");
    await expect(start(A)).rejects.toThrow("GAME_CLOSED");
    await act("start");
    await start(A);
    await act("end");
    await expect(start(A)).rejects.toThrow("GAME_CLOSED");
  });

  it("종료 전에 시작한 도전은 15초까지만 받는다", async () => {
    await act("next");
    await act("start");
    const first = await start(A);
    const late = await start(B);
    await act("end");
    await expect(act("reveal")).rejects.toThrow("STILL_SUBMITTING");
    await stop(A, first, 10);
    await db.exec("update stage_runs set ended_at = ended_at - interval '16 seconds'");
    await db.exec("update attempts set started_at = started_at - interval '17 seconds'");
    await expect(stop(B, late, 10)).rejects.toThrow("STAGE_CLOSED");
    await act("reveal");
  });
});

describe("팀 배정", () => {
  const myTeam = async (uid: string) => (await as<{ team: string | null }>(uid, "select my_team() as team"))[0].team;

  beforeEach(async () => {
    await t.addUser(NEW, "새사람");
  });

  it("확인된 이메일로 배정되고, 직접 배정이 우선한다", async () => {
    expect(await myTeam(NEW)).toBeNull();
    await as(HOST, "select admin_set_team_emails($1)", [JSON.stringify([{ email: " 000C@test.dev ", team: "A" }])]);
    expect(await myTeam(NEW)).toBe("A");
    await as(HOST, "select admin_set_member_team($1, 'B')", [NEW]);
    expect(await myTeam(NEW)).toBe("B");
    // 이메일 목록을 다시 저장하면 직접 배정은 해제된다.
    await as(HOST, "select admin_set_team_emails($1)", [JSON.stringify([{ email: "000c@test.dev", team: "A" }])]);
    expect(await myTeam(NEW)).toBe("A");
    await db.query("update auth.users set email_confirmed_at = null where id = $1", [NEW]);
    expect(await myTeam(NEW)).toBeNull();
  });

  it("미배정 사용자는 참여할 수 없고 관리자 목록에 보인다", async () => {
    await t.setStage(GAME, "live");
    await expect(start(NEW)).rejects.toThrow("TEAM_REQUIRED");
    const users = await as(HOST, "select display_name from admin_users() where team is null order by 1");
    expect(users).toEqual([{ display_name: "사회자" }, { display_name: "새사람" }]);
    await expect(as(NEW, "select * from admin_users()")).rejects.toThrow("NOT_ADMIN");
    // 마지막 접속 시각: 본인 것만 갱신되고 관리자 목록에 보인다.
    const seen = async () =>
      (await as<{ last_seen_at: string | null }>(HOST, "select last_seen_at from admin_users() where user_id = $1", [NEW]))[0]
        .last_seen_at;
    expect(await seen()).toBeNull();
    await as(NEW, "select touch_seen()");
    expect(await seen()).not.toBeNull();
    await expect(as(NEW, "insert into team_members values (auth.uid(), 'A')")).rejects.toThrow(/permission denied/);
  });
});

describe("팀 점수", () => {
  it("공개한 뒤에만 팀 배정자 순위로 참가자 수(N)점부터 합산한다", async () => {
    await act("next");
    await act("start");
    await play(A, 7770);
    await play(B, 7000);
    await act("end");
    expect(await scores()).toEqual({ A: 0, B: 0, C: 0, D: 0 });
    await act("reveal");
    // 팀이 정해진 참가자는 2명이므로 1등 2점, 2등 1점
    expect(await scores()).toEqual({ A: 2, B: 1, C: 0, D: 0 });
    // 다시 시작하면 공개가 취소된다.
    await act("start");
    expect(await scores()).toEqual({ A: 0, B: 0, C: 0, D: 0 });
  });

  it("개인전 1등 점수는 설정으로 바꿀 수 있다", async () => {
    await as(HOST, "select host_set_scoring('{80,60,45,25}', 20)");
    await act("next");
    await act("start");
    await play(A, 7770);
    await play(B, 7000);
    await act("end");
    await act("reveal");
    expect(await scores()).toEqual({ A: 20, B: 19, C: 0, D: 0 });
    await expect(as(A, "select host_set_scoring('{1}', null)")).rejects.toThrow("NOT_ADMIN");
    await expect(as(HOST, "select host_set_scoring('{}', null)")).rejects.toThrow("INVALID_POINTS");
  });

  it("줄다리기는 토너먼트가 승자를 정하므로 직접 지정할 수 없다", async () => {
    await t.setStage("tug-of-war", "ready");
    await expect(act("start")).rejects.toThrow("BRACKET_REQUIRED");
    await as(HOST, "select host_draw_bracket()");
    await as(HOST, "select host_tug_prepare()");
    await act("start");
    await act("end"); // 마감 전 종료 → 판 무효
    await expect(act("reveal")).rejects.toThrow("NO_WINNER");
    await expect(as(HOST, "select host_set_winner('B', $1)", [(await state()).version])).rejects.toThrow(
      "INVALID_ACTION",
    );
  });

  it("전체 초기화는 기록과 결과만 지운다", async () => {
    await act("next");
    await act("start");
    await play(A, 7770);
    await act("end");
    await act("reveal");
    await as(HOST, "select host_reset_all()");
    expect(await state()).toMatchObject({ stage_id: "lobby", phase: "ready", revealed: false });
    expect(await scores()).toEqual({ A: 0, B: 0, C: 0, D: 0 });
    expect((await db.query("select 1 from attempts")).rows).toHaveLength(0);
    expect((await db.query("select 1 from team_members")).rows).toHaveLength(2);
  });
});
