// 마이그레이션을 메모리 Postgres(PGlite)에서 실행한다.
// Supabase의 auth·realtime 스키마와 역할은 최소한으로 흉내 낸다.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migrations = readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"));

export const A = "00000000-0000-0000-0000-00000000000a";
export const B = "00000000-0000-0000-0000-00000000000b";
export const GAME = "stopwatch-777";

export async function createDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create schema realtime;
    create table realtime.messages (topic text, extension text, event text, payload jsonb);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql as
      $$ select current_setting('test.topic', true) $$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
      language sql security definer as
      $$ insert into realtime.messages values (topic, 'broadcast', event, payload) $$;
    grant usage on schema auth, public, realtime to anon, authenticated;
    grant select, insert on realtime.messages to authenticated;
    create publication supabase_realtime;
  `);
  for (const migration of migrations) await db.exec(migration);

  async function as<T = Record<string, unknown>>(uid: string, sql: string, params: unknown[] = []) {
    await db.query("select set_config('test.uid', $1, false)", [uid]);
    await db.exec("set role authenticated");
    try {
      return (await db.query<T>(sql, params)).rows;
    } finally {
      await db.exec("reset role");
    }
  }

  /** 가입 + 이름 확인 + (선택) 팀 직접 배정 */
  async function addUser(id: string, name: string, team?: string) {
    await db.query("insert into auth.users values ($1, $2, now())", [id, `${id.slice(-4)}@test.dev`]);
    await as(id, "select confirm_display_name($1)", [name]);
    if (team) await db.query("insert into team_members values ($1, $2)", [id, team]);
  }

  /** 사회자 조작을 거치지 않고 상태를 바로 만든다. */
  const setStage = (stage: string, phase: "ready" | "live" | "ended") =>
    db.query("update event_state set stage_id = $1, phase = $2", [stage, phase]);

  return { db, as, addUser, setStage };
}
