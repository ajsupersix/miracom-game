import { beforeEach, describe, expect, it } from "vitest";
import { A, createDb } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";

let t: Awaited<ReturnType<typeof createDb>>;
let as: typeof t.as;

const isOpen = async () =>
  (await as<{ entry_open: boolean }>(A, "select entry_open from event_info"))[0].entry_open;

beforeEach(async () => {
  t = await createDb();
  ({ as } = t);
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.db.query("insert into admins values ($1)", [HOST]);
});

describe("입장 오픈", () => {
  it("기본값은 닫힘이고 비로그인(anon)도 읽을 수 있다", async () => {
    await t.db.exec("set role anon");
    try {
      const { rows } = await t.db.query<{ entry_open: boolean }>("select entry_open from event_info");
      expect(rows).toEqual([{ entry_open: false }]);
    } finally {
      await t.db.exec("reset role");
    }
  });

  it("관리자만 열고 닫을 수 있다", async () => {
    await expect(as(A, "select host_set_entry_open(true)")).rejects.toThrow("NOT_ADMIN");
    await expect(as(A, "update event_info set entry_open = true")).rejects.toThrow(/permission denied/);
    expect(await isOpen()).toBe(false);

    await as(HOST, "select host_set_entry_open(true)");
    expect(await isOpen()).toBe(true);
    await as(HOST, "select host_set_entry_open(false)");
    expect(await isOpen()).toBe(false);
    await expect(as(HOST, "select host_set_entry_open(null)")).rejects.toThrow("INVALID_INFO");
  });

  it("행사 정보를 저장해도 입장 상태는 바뀌지 않는다", async () => {
    await as(HOST, "select host_set_entry_open(true)");
    await as(HOST, "select host_set_event_info('환영', '', '', '', '', '', '', '')");
    expect(await isOpen()).toBe(true);
  });
});
