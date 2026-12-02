import { beforeEach, describe, expect, it } from "vitest";
import { A, createDb } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";

let t: Awaited<ReturnType<typeof createDb>>;
let as: typeof t.as;

const read = async () =>
  (await as<{ volume: number; muted: boolean; bgm_off: boolean }>(A, "select volume, muted, bgm_off from sound_settings"))[0];

beforeEach(async () => {
  t = await createDb();
  ({ as } = t);
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.db.query("insert into admins values ($1)", [HOST]);
});

describe("사운드 설정", () => {
  it("기본값을 누구나 읽을 수 있다", async () => {
    expect(await read()).toEqual({ volume: 70, muted: false, bgm_off: false });
  });

  it("관리자만 바꿀 수 있다", async () => {
    await as(HOST, "select host_set_sound($1, $2, $3)", [30, true, true]);
    expect(await read()).toEqual({ volume: 30, muted: true, bgm_off: true });
    await expect(as(A, "select host_set_sound($1, $2, $3)", [10, false, false])).rejects.toThrow(/NOT_ADMIN/);
  });

  it("음량은 0~100만 허용한다", async () => {
    await expect(as(HOST, "select host_set_sound($1, $2, $3)", [101, false, false])).rejects.toThrow(/INVALID_SOUND/);
    await expect(as(HOST, "select host_set_sound($1, $2, $3)", [-1, false, false])).rejects.toThrow(/INVALID_SOUND/);
  });
});
