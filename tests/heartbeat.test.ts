// 접속 하트비트: touch_seen()이 마지막 접속 시각을 남기고, 30초 안이면 접속 중으로 센다.
import { beforeEach, describe, expect, it } from "vitest";
import { A, B, createDb } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";
let t: Awaited<ReturnType<typeof createDb>>;

type Row = { user_id: string; online: boolean; is_admin: boolean };
const users = async () => Object.fromEntries((await t.as<Row>(HOST, "select * from admin_users()")).map((r) => [r.user_id, r]));
const ago = (uid: string, seconds: number) =>
  t.db.query("update profiles set last_seen_at = now() - make_interval(secs => $2) where id = $1", [uid, seconds]);

beforeEach(async () => {
  t = await createDb();
  await t.addUser(HOST, "사회자");
  await t.db.query("insert into admins values ($1)", [HOST]);
  await t.addUser(A, "에이", "A");
  await t.addUser(B, "비이", "B");
});

describe("접속 하트비트", () => {
  it("두 사람이 접속했다가 한 사람이 나가면 30초 뒤 접속 중에서 빠진다", async () => {
    expect((await users())[A].online).toBe(false);
    await t.as(A, "select touch_seen()");
    await t.as(B, "select touch_seen()");
    let u = await users();
    expect([u[A].online, u[B].online]).toEqual([true, true]);

    // B는 창을 닫음(하트비트 멈춤), A는 15초마다 계속 보냄
    await ago(A, 20);
    await ago(B, 20);
    await t.as(A, "select touch_seen()");
    u = await users();
    expect([u[A].online, u[B].online]).toEqual([true, true]); // 20초: 아직 접속 중

    await ago(B, 31);
    u = await users();
    expect([u[A].online, u[B].online]).toEqual([true, false]); // 31초: B 빠짐
  });

  it("15초 주기 하트비트가 무시되지 않는다 (5초 안의 반복만 건너뜀)", async () => {
    await ago(A, 15);
    await t.as(A, "select touch_seen()");
    const { rows } = await t.db.query<{ s: number }>(
      "select extract(epoch from now() - last_seen_at)::int as s from profiles where id = $1",
      [A],
    );
    expect(rows[0].s).toBe(0);
  });

  it("호스트도 하트비트를 남기지만 is_admin으로 구분된다. 참가자는 목록을 볼 수 없다", async () => {
    await t.as(HOST, "select touch_seen()");
    expect((await users())[HOST]).toMatchObject({ online: true, is_admin: true });
    await expect(t.as(A, "select * from admin_users()")).rejects.toThrow("NOT_ADMIN");
  });
});
