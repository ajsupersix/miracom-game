import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { A, B, createDb, GAME } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";
const NEW = "00000000-0000-0000-0000-00000000000c";
const LATE = "00000000-0000-0000-0000-00000000000d";

let t: Awaited<ReturnType<typeof createDb>>;
let db: PGlite;
let as: typeof t.as;

type TeamRow = { team: string; name: string; capacity: number; members: number };

const teams = async () => as<TeamRow>(A, "select team, name, capacity, members from get_teams()");
const NAMES = { A: "1팀", B: "2팀", C: "3팀", D: "4팀" };
const setTeams = (names: Record<string, string>, capacity = 5, uid = HOST) =>
  as(uid, "select host_set_teams($1, $2)", [JSON.stringify({ ...NAMES, ...names }), capacity]);
const move = (uid: string, team: string | null) => as(HOST, "select admin_set_member_team($1, $2)", [uid, team]);
const myTeam = async (uid: string) => (await as<{ team: string | null }>(uid, "select my_team() as team"))[0].team;
const method = async (uid: string) =>
  (await as<{ method: string | null }>(HOST, "select method from admin_users() where user_id = $1", [uid]))[0].method;

beforeEach(async () => {
  t = await createDb();
  ({ db, as } = t);
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.addUser(B, "비이", "B");
  await t.addUser(NEW, "새사람");
  await t.addUser(LATE, "늦은이");
  await db.query("insert into admins values ($1)", [HOST]);
});

describe("팀명", () => {
  it("기본값은 1팀~4팀(정원 8)이고 관리자가 4팀 모두 바꿀 수 있다", async () => {
    expect((await teams()).map((r) => [r.team, r.name, r.capacity])).toEqual([
      ["A", "1팀", 8],
      ["B", "2팀", 8],
      ["C", "3팀", 8],
      ["D", "4팀", 8],
    ]);
    await setTeams({ A: "  불꽃  ", D: "가나다라마바사아자차" });
    expect((await teams()).map((r) => r.name)).toEqual(["불꽃", "2팀", "3팀", "가나다라마바사아자차"]);
  });

  it("팀마다 서로 다른 색을 가진다", async () => {
    const colors = (await as<{ color: string }>(A, "select color from get_teams()")).map((r) => r.color);
    expect(new Set(colors).size).toBe(4);
  });

  it.each([[""], ["   "], ["열한 글자를 넘긴 팀명"]])("%j은 저장하지 않는다", async (name) => {
    await expect(setTeams({ A: name })).rejects.toThrow("INVALID_NAME");
    expect((await teams())[0].name).toBe("1팀");
  });

  it("같은 이름의 팀은 만들 수 없다", async () => {
    await expect(setTeams({ A: "2팀" })).rejects.toThrow("DUPLICATE_NAME");
  });

  it("참가자는 바꿀 수 없다", async () => {
    await expect(setTeams({ A: "x" }, 5, A)).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "update teams set name = 'x'")).rejects.toThrow(/permission denied/);
  });
});

describe("팀 배정은 호스트만", () => {
  it("참가자는 팀을 고르거나 바꿀 수 없다 (함수도 테이블 쓰기도 없다)", async () => {
    await expect(as(NEW, "select choose_team('A')")).rejects.toThrow(/does not exist/);
    await expect(as(NEW, "select admin_set_member_team(auth.uid(), 'A')")).rejects.toThrow("NOT_ADMIN");
    await expect(as(NEW, "insert into team_members (user_id, team, source) values (auth.uid(), 'A', 'self')")).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(A, "update team_members set team = 'B'")).rejects.toThrow(/permission denied/);
    await expect(as(A, "delete from team_members")).rejects.toThrow(/permission denied/);
    await expect(as(NEW, "insert into team_emails values ('x@y.z', 'A')")).rejects.toThrow(/permission denied/);
    expect(await myTeam(NEW)).toBeNull();
    expect(await myTeam(A)).toBe("A");
  });

  it("호스트가 배정하면 팀이 정해지고 관리자배정으로 표시된다", async () => {
    await move(NEW, "C");
    expect(await myTeam(NEW)).toBe("C");
    expect(await method(NEW)).toBe("admin");
  });

  it("정원은 참고용이라 넘겨도 배정된다", async () => {
    await setTeams({}, 1);
    await move(NEW, "A");
    await move(LATE, "A");
    expect((await teams())[0].members).toBe(3);
  });

  it("로그인하지 않은 사전 배정자의 자리도 인원에 세고, 로그인해도 두 번 세지 않는다", async () => {
    await as(HOST, "select admin_set_team_emails($1)", [JSON.stringify([{ email: "00e0@test.dev", team: "D" }])]);
    expect((await teams())[3].members).toBe(1);
    const PRE = "00000000-0000-0000-0000-0000000000e0";
    await t.addUser(PRE, "사전배정");
    expect(await myTeam(PRE)).toBe("D");
    expect(await method(PRE)).toBe("email");
    expect((await teams())[3].members).toBe(1);
  });

  it("배정이 바뀌면 teams의 갱신 시각이 바뀐다 (참가자 화면이 이 변경으로 팀 배정을 알아챈다)", async () => {
    const stamp = async () => (await db.query<{ at: string }>("select max(updated_at)::text as at from teams")).rows[0].at;
    const before = await stamp();
    await move(NEW, "A");
    expect(await stamp()).not.toBe(before);
  });

  it("관리자 목록에 관리자 여부가 나온다", async () => {
    const rows = await as<{ display_name: string; is_admin: boolean }>(HOST, "select display_name, is_admin from admin_users()");
    expect(rows.find((r) => r.display_name === "사회자")?.is_admin).toBe(true);
    expect(rows.find((r) => r.display_name === "새사람")?.is_admin).toBe(false);
  });
});

describe("남은 인원 랜덤 배정", () => {
  const assign = (uid = HOST) => as<{ n: number }>(uid, "select admin_assign_unassigned() as n");
  const sizes = async () => (await teams()).map((r) => r.members);

  it("미배정 참가자를 인원이 적은 팀부터 고르게 배정하고 관리자는 건드리지 않는다", async () => {
    // 현재: A 1명, B 1명. 미배정 참가자: NEW, LATE (사회자는 관리자)
    for (const [i, id] of ["01", "02", "03", "04", "05", "06"].entries()) {
      await t.addUser(`00000000-0000-0000-0000-0000000000${id}`, `참가${i + 1}번`);
    }
    expect((await assign())[0].n).toBe(8);
    const after = await sizes(); // 기존 2명 + 배정 8명 = 10명이 3·3·2·2로 나뉜다.
    expect([...after].sort()).toEqual([2, 2, 3, 3]);
    expect(await myTeam(HOST)).toBeNull();
    expect((await assign())[0].n).toBe(0);
  });

  it("이름을 확인하지 않은 사람은 배정하지 않는다", async () => {
    const GHOST = "00000000-0000-0000-0000-0000000000aa";
    await db.query("insert into auth.users values ($1, 'ghost@test.dev', now())", [GHOST]);
    await assign();
    expect(await myTeam(GHOST)).toBeNull();
  });

  it("호스트만 실행할 수 있다", async () => {
    await expect(assign(NEW)).rejects.toThrow("NOT_ADMIN");
  });

  it("게임 진행 중에도 미배정자는 배정할 수 있다", async () => {
    await t.setStage(GAME, "live");
    expect((await assign())[0].n).toBe(2);
  });
});

describe("팀 이동", () => {
  it("미배정으로 되돌리면 사전 배정보다 우선하고 다시 고를 수 있다", async () => {
    await as(HOST, "select admin_set_team_emails($1)", [JSON.stringify([{ email: "000c@test.dev", team: "A" }])]);
    await move(NEW, null);
    expect(await myTeam(NEW)).toBeNull();
    expect(await method(NEW)).toBeNull();
    await move(NEW, "B");
    expect(await myTeam(NEW)).toBe("B");
    await move(NEW, "A");
    expect(await method(NEW)).toBe("admin");
  });

  it("진행 중에는 팀원을 옮길 수 없지만 미배정자는 배정할 수 있다", async () => {
    await as(HOST, "select admin_set_team_emails($1)", [JSON.stringify([{ email: "000d@test.dev", team: "A" }])]);
    await t.setStage(GAME, "live");
    await expect(move(A, "B")).rejects.toThrow("STAGE_LIVE");
    await expect(move(A, null)).rejects.toThrow("STAGE_LIVE");
    await expect(
      as(HOST, "select admin_set_team_emails($1)", [JSON.stringify([{ email: "000d@test.dev", team: "B" }])]),
    ).rejects.toThrow("STAGE_LIVE");
    await expect(as(HOST, "select admin_remove_team_email('000d@test.dev')")).rejects.toThrow("STAGE_LIVE");
    expect([await myTeam(A), await myTeam(LATE)]).toEqual(["A", "A"]);
    await move(NEW, "B");
    await t.setStage(GAME, "ended");
    await move(A, "B");
    expect(await myTeam(A)).toBe("B");
  });

  it("팀을 옮겨도 이미 낸 기록의 점수는 원래 팀에 남는다", async () => {
    await t.setStage(GAME, "live");
    const id = (await as<{ attempt_id: string }>(A, "select * from start_attempt($1)", [GAME]))[0].attempt_id;
    await db.query("update attempts set started_at = started_at - interval '7.8 seconds' where id = $1", [id]);
    await as(A, "select * from stop_attempt($1, 7770)", [id]);
    await db.query("insert into stage_runs values ($1, now(), now(), null)", [GAME]);
    await t.setStage(GAME, "ended");
    await move(A, "B");
    expect(await as(A, "select points from get_team_scores() order by team")).toEqual([{ points: 2 }, { points: 0 }, { points: 0 }, { points: 0 }]);
  });
});
