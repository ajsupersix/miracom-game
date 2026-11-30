// 마이그레이션을 메모리 Postgres(PGlite)에서 실행해 DB 규칙을 검증한다.
// Supabase의 auth 스키마와 역할은 최소한으로 흉내 낸다.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const migrations = ["0001_init.sql", "0002_admin.sql"].map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"));
const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const GAME = "stopwatch-777";

let db: PGlite;

async function as<T = Record<string, unknown>>(uid: string, sql: string, params: unknown[] = []) {
  await db.query("select set_config('test.uid', $1, false)", [uid]);
  await db.exec("set role authenticated");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}

const start = async (uid: string) =>
  (await as<{ attempt_id: string; attempts_used: number }>(uid, "select * from start_attempt($1)", [GAME]))[0];

const stop = async (uid: string, id: string, ms: number) =>
  (await as<{ status: string; result_value: number }>(uid, "select * from stop_attempt($1, $2)", [id, ms]))[0];

/** 서버에서 serverMs가 흐른 것처럼 시작 시각을 앞당긴 뒤 정지한다. */
async function play(uid: string, clientMs: number, serverMs = clientMs + 200) {
  const { attempt_id } = await start(uid);
  await db.query("update attempts set started_at = clock_timestamp() - make_interval(secs => $2) where id = $1", [
    attempt_id,
    serverMs / 1000,
  ]);
  return { id: attempt_id, ...(await stop(uid, attempt_id, clientMs)) };
}

const board = () =>
  as<{ user_id: string; result_value: number; rank_value: number }>(A, "select * from get_leaderboard($1)", [GAME]);

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    create publication supabase_realtime;
  `);
  for (const migration of migrations) await db.exec(migration);
  await db.query("insert into auth.users values ($1), ($2)", [A, B]);
  await as(A, "select confirm_display_name($1)", ["  김   미라 "]);
  await as(B, "select confirm_display_name($1)", ["이콤"]);
});

describe("이름 확인", () => {
  it("공백을 정리하고 한 번만 설정된다", async () => {
    expect(await as(A, "select display_name from profiles")).toEqual([{ display_name: "김 미라" }]);
    await expect(as(A, "select confirm_display_name('다른 이름')")).rejects.toThrow("NAME_ALREADY_CONFIRMED");
  });
});

describe("도전 횟수", () => {
  it("시작 순간 차감되고 4번째는 거부된다", async () => {
    for (const n of [1, 2, 3]) expect((await start(A)).attempts_used).toBe(n);
    await expect(start(A)).rejects.toThrow("NO_ATTEMPTS_LEFT");
  });

  it("새 도전을 시작하면 이전 진행 건은 정지할 수 없다", async () => {
    const first = await start(A);
    await start(A);
    await expect(stop(A, first.attempt_id, 10)).rejects.toThrow("ATTEMPT_CLOSED");
  });

  it("닫힌 게임은 시작할 수 없다", async () => {
    await db.exec("update games set is_open = false");
    await expect(start(A)).rejects.toThrow("GAME_CLOSED");
  });
});

describe("시간 검증", () => {
  it("기기 측정값을 0.01초 단위로 버림해 기록한다", async () => {
    expect(await play(A, 7779)).toMatchObject({ status: "valid", result_value: 777 });
  });

  it.each([
    ["서버 시간이 허용치보다 길다", 7770, 9000],
    ["기기 시간이 서버보다 길다", 7770, 3000],
    ["최대 진행 시간 초과", 61000, 61100],
  ])("무효: %s", async (_label, client, server) => {
    expect((await play(A, client, server)).status).toBe("rejected");
    expect(await board()).toHaveLength(0);
  });

  it("같은 값의 재전송은 같은 결과, 다른 값은 거부", async () => {
    const r = await play(A, 7000);
    expect(await stop(A, r.id, 7000)).toMatchObject({ status: "valid", result_value: 700 });
    await expect(stop(A, r.id, 7770)).rejects.toThrow("ATTEMPT_CLOSED");
  });

  it("남의 도전은 정지할 수 없다", async () => {
    const { attempt_id } = await start(A);
    await expect(stop(B, attempt_id, 10)).rejects.toThrow("ATTEMPT_NOT_FOUND");
  });
});

describe("리더보드", () => {
  it("최고 기록만 반영하고, 동점은 먼저 낸 사람이 우선", async () => {
    await play(A, 7500);
    await play(B, 7800); // 차이 0.03
    await play(A, 7740); // 차이 0.03, B보다 늦음
    await play(A, 7000); // 더 나쁜 기록은 무시
    expect(await board()).toMatchObject([
      { user_id: B, rank_value: 3 },
      { user_id: A, rank_value: 3, result_value: 774 },
    ]);
  });

  it("운영자 승인으로 무효 기록을 구제한다", async () => {
    const r = await play(A, 7770, 9500);
    await expect(as(A, "select approve_attempt($1)", [r.id])).rejects.toThrow(/permission denied/);
    await db.query("select approve_attempt($1)", [r.id]);
    expect(await board()).toMatchObject([{ user_id: A, rank_value: 0 }]);
  });
});

describe("관리자 초기화", () => {
  const reset = async (uid: string, scope: string) =>
    (await as<{ n: number }>(uid, "select admin_reset($1, $2) as n", [GAME, scope]))[0].n;
  const used = async (uid: string) =>
    (await db.query("select 1 from attempts where user_id = $1", [uid])).rows.length;

  beforeEach(async () => {
    await db.query("insert into admins values ($1)", [A]);
  });

  it("관리자가 아니면 실행할 수 없고 관리자 목록도 수정할 수 없다", async () => {
    await expect(reset(B, "all")).rejects.toThrow("NOT_ADMIN");
    await expect(as(B, "select * from admin_participants($1)", [GAME])).rejects.toThrow("NOT_ADMIN");
    await expect(as(B, "insert into admins values (auth.uid())")).rejects.toThrow(/permission denied/);
    expect(await as(B, "select is_admin() as ok")).toEqual([{ ok: false }]);
  });

  it("횟수를 모두 쓴 사람만 초기화하고 다시 도전할 수 있다", async () => {
    for (const ms of [7000, 7100, 7200]) await play(A, ms);
    await play(B, 7500);
    expect(await as(A, "select attempts_used, exhausted from admin_participants($1) order by 1", [GAME])).toEqual([
      { attempts_used: 1, exhausted: false },
      { attempts_used: 3, exhausted: true },
    ]);
    expect(await reset(A, "exhausted")).toBe(1);
    expect(await used(A)).toBe(0);
    expect(await used(B)).toBe(1);
    expect(await board()).toMatchObject([{ user_id: B }]);
    expect((await start(A)).attempts_used).toBe(1);
  });

  it("마지막 도전이 진행 중이면 제외하고, 오래 방치됐으면 포함한다", async () => {
    for (let i = 0; i < 3; i++) await start(B);
    expect(await reset(A, "exhausted")).toBe(0);
    await db.exec("update attempts set started_at = started_at - interval '2 minutes'");
    expect(await reset(A, "exhausted")).toBe(1);
  });

  it("전체 초기화는 모든 도전과 기록을 지운다", async () => {
    await play(A, 7000);
    await play(B, 7500);
    expect(await reset(A, "all")).toBe(2);
    expect((await db.query("select 1 from attempts")).rows).toHaveLength(0);
    expect(await board()).toHaveLength(0);
  });

  it("알 수 없는 범위는 거부한다", async () => {
    await expect(reset(A, "everyone")).rejects.toThrow("INVALID_SCOPE");
  });
});

describe("접근 제어", () => {
  it("직접 쓰기는 불가", async () => {
    for (const sql of [
      "insert into scores values ('stopwatch-777', auth.uid(), 'x', 777, 0, now())",
      "delete from attempts",
      "update games set max_attempts = 99",
      "update profiles set display_name = 'xx'",
    ]) {
      await expect(as(A, sql)).rejects.toThrow(/permission denied/);
    }
  });

  it("남의 도전·프로필은 보이지 않는다", async () => {
    await start(A);
    expect(await as(B, "select * from attempts")).toHaveLength(0);
    expect(await as(B, "select * from profiles where id = $1", [A])).toHaveLength(0);
  });

  it("비로그인(anon)은 조회도 함수 실행도 불가", async () => {
    await db.exec("set role anon");
    await expect(db.query("select * from scores")).rejects.toThrow(/permission denied/);
    await expect(db.query("select * from start_attempt('stopwatch-777')")).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
  });
});
