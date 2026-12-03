// Supabase API(pg_safeupdate)는 WHERE 없는 UPDATE/DELETE를 21000 오류로 막는다. 테스트 DB(PGlite)에는 이 검사가 없어 여기서 대신 잡는다.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 0017에서 WHERE를 붙여 다시 만든 함수의 원래 정의. 이미 운영에 적용된 파일이라 고치지 않는다.
const SUPERSEDED = ["0014_relay_draw.sql: update public.rr_settings"];

describe("마이그레이션", () => {
  it("UPDATE/DELETE에는 모두 WHERE가 있다", () => {
    const missing: string[] = [];
    for (const file of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql"))) {
      const sql = readFileSync(`supabase/migrations/${file}`, "utf8").replace(/--.*$/gm, "");
      for (const [statement, target] of sql.matchAll(/\b(update\s+public\.\w+|delete\s+from\s+public\.\w+)[^;]*;/gi)) {
        if (/\bwhere\b/i.test(statement)) continue;
        const key = `${file}: ${target.replace(/\s+/g, " ").toLowerCase()}`;
        if (!SUPERSEDED.includes(key)) missing.push(key);
      }
    }
    expect(missing).toEqual([]);
  });
});
