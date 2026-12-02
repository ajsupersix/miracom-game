import { beforeEach, describe, expect, it } from "vitest";
import { A, createDb } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";

let t: Awaited<ReturnType<typeof createDb>>;
let as: typeof t.as;

type Row = { welcome_message: string; event_at: string; venue: string; naver_url: string; kakao_url: string; tmap_url: string; notes: string };
const read = async () => (await as<Row>(A, "select * from event_info"))[0];
const save = (uid: string, v: Partial<Record<string, string>> = {}) =>
  as(uid, "select host_set_event_info($1, $2, $3, $4, $5, $6, $7, $8)", [
    v.welcome ?? "환영합니다",
    v.at ?? "12월 19일 18:30",
    v.venue ?? "미라콤 홀",
    v.address ?? "서울시 어딘가 1",
    v.notes ?? "",
    v.naver ?? "",
    v.kakao ?? "",
    v.tmap ?? "",
  ]);

beforeEach(async () => {
  t = await createDb();
  ({ as } = t);
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.db.query("insert into admins values ($1)", [HOST]);
});

describe("행사 정보", () => {
  it("기본 환영 메시지가 있고 비로그인(anon)도 읽을 수 있다", async () => {
    await t.db.exec("set role anon");
    try {
      const { rows } = await t.db.query<Row>("select welcome_message, naver_url from event_info");
      expect(rows).toHaveLength(1);
      expect(rows[0].welcome_message).toContain("환영");
      expect(rows[0].naver_url).toBe("");
    } finally {
      await t.db.exec("reset role");
    }
  });

  it("관리자만 저장할 수 있고 앞뒤 공백은 지워진다", async () => {
    await save(HOST, { venue: "  미라콤 홀  ", naver: " https://naver.me/abc " });
    const row = await read();
    expect(row.venue).toBe("미라콤 홀");
    expect(row.naver_url).toBe("https://naver.me/abc");
    await expect(save(A)).rejects.toThrow(/NOT_ADMIN/);
  });

  it("지도 링크는 비우거나 https:// 로 시작해야 한다", async () => {
    await save(HOST, { naver: "https://naver.me/abc", kakao: "", tmap: "https://tmap.life/x" });
    for (const bad of ["http://naver.me/abc", "javascript:alert(1)", "naver.me/abc", "https://a b"]) {
      await expect(save(HOST, { kakao: bad })).rejects.toThrow(/INVALID_URL/);
    }
    expect((await read()).kakao_url).toBe("");
  });

  it("길이 제한을 넘으면 거부한다", async () => {
    await expect(save(HOST, { welcome: "가".repeat(201) })).rejects.toThrow(/INVALID_INFO/);
    await expect(save(HOST, { notes: "가".repeat(501) })).rejects.toThrow(/INVALID_INFO/);
  });

  it("일반 사용자는 테이블을 직접 수정할 수 없다", async () => {
    await expect(as(A, "update event_info set venue = '해킹' where true")).rejects.toThrow();
  });
});
