// 릴레이 그림 퀴즈 제시어(속담)를 DB에 넣는다. data/proverbs.json → public.rr_words
//
//   PowerShell:  $env:SUPABASE_SERVICE_ROLE_KEY="sb_secret_..."; npm run seed:proverbs
//   파일만 검사: npm run seed:proverbs -- --check     (DB 접속 없음, 키 필요 없음)
//   미리 보기:   npm run seed:proverbs -- --dry-run   (DB를 읽기만 하고 쓰지 않음)
//
// - 이미 같은 제시어가 있으면 건너뛴다. 여러 번 실행해도 안전하다.
// - 제시어 길이 제한이 40자이므로 먼저 supabase/migrations/0016_relay_hints.sql을 실행해야 한다.
// - 서비스 키는 모든 데이터에 접근할 수 있다. 환경 변수로만 받고, 파일·클라이언트 코드·Git에 넣지 않는다.
//   (이 스크립트는 서버(터미널)에서만 실행되며 키를 출력하지 않는다.)
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

type Difficulty = "easy" | "normal";
type Entry = { word: string; difficulty: Difficulty };

/** rr_words.difficulty 컬럼 값. JSON의 값과 같은 형식이지만, 다르게 오면 여기서 바꾼다. */
const DIFFICULTY: Record<string, Difficulty> = { easy: "easy", normal: "normal", medium: "normal" };
const MAX_LEN = 40;
const FILE = "data/proverbs.json";

const args = new Set(process.argv.slice(2));
const checkOnly = args.has("--check");
const dryRun = args.has("--dry-run");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** DB(host_rr_add_words)와 같은 규칙: 앞뒤 공백 제거, 연속 공백은 하나로. 띄어쓰기는 그대로 둔다. */
const clean = (word: string) => word.replace(/\s+/g, " ").trim();

function load(): { entries: Entry[]; duplicates: number } {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(FILE, "utf8"));
  } catch (e) {
    fail(`${FILE}을 읽지 못했습니다: ${e instanceof Error ? e.message : e}`);
  }
  if (!Array.isArray(raw)) fail(`${FILE}은 [{ "word": "...", "difficulty": "easy" }] 형태의 배열이어야 합니다.`);

  const problems: string[] = [];
  const seen = new Set<string>();
  const entries: Entry[] = [];
  let duplicates = 0;
  raw.forEach((item: unknown, i) => {
    const row = item as { word?: unknown; difficulty?: unknown } | null;
    const word = typeof row?.word === "string" ? clean(row.word) : "";
    const difficulty = typeof row?.difficulty === "string" ? DIFFICULTY[row.difficulty] : undefined;
    if (!word || [...word].length > MAX_LEN) problems.push(`#${i + 1}: 제시어는 1~${MAX_LEN}자여야 합니다. (${JSON.stringify(row?.word)})`);
    else if (!difficulty) problems.push(`#${i + 1}: 알 수 없는 난이도 ${JSON.stringify(row?.difficulty)} (${word})`);
    else if (seen.has(word)) duplicates++;
    else {
      seen.add(word);
      entries.push({ word, difficulty });
    }
  });
  if (problems.length) fail(`${FILE}에 문제가 있어 중단합니다. DB는 건드리지 않았습니다.\n- ${problems.join("\n- ")}`);
  return { entries, duplicates };
}

async function main() {
  const { entries, duplicates } = load();
  const byLevel = (d: Difficulty) => entries.filter((e) => e.difficulty === d).length;
  console.log(`${FILE}: 제시어 ${entries.length}개 (쉬움 ${byLevel("easy")}, 보통 ${byLevel("normal")})${duplicates ? `, 파일 안 중복 ${duplicates}개 제외` : ""}`);
  if (checkOnly) return console.log("검사만 했습니다. 문제가 없습니다.");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    fail("NEXT_PUBLIC_SUPABASE_URL(.env.local)과 SUPABASE_SERVICE_ROLE_KEY 환경 변수가 필요합니다.");
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: existing, error: readError } = await db.from("rr_words").select("word");
  if (readError) fail(`제시어 테이블을 읽지 못했습니다: ${readError.message}`);
  const have = new Set((existing ?? []).map((r: { word: string }) => r.word));
  const fresh = entries.filter((e) => !have.has(e.word));
  const skipped = entries.length - fresh.length + duplicates;

  if (dryRun || fresh.length === 0) {
    console.log(`${dryRun ? "[미리 보기] " : ""}추가될 것 ${fresh.length}개 / 건너뛸 것 ${skipped}개`);
    for (const e of fresh) console.log(`  + ${e.word} (${e.difficulty})`);
    return;
  }

  // 동시에 다른 곳에서 넣었더라도 중복은 DB가 무시한다. 실제로 들어간 행만 세기 위해 돌려받는다.
  const { data: inserted, error } = await db
    .from("rr_words")
    .upsert(fresh, { onConflict: "word", ignoreDuplicates: true })
    .select("word");
  if (error) {
    if (error.code === "23514") {
      fail("제시어 길이 제한에 걸렸습니다. supabase/migrations/0016_relay_hints.sql을 먼저 실행해 주세요. (20자 → 40자)");
    }
    fail(`등록하지 못했습니다: ${error.message}`);
  }
  const added = inserted?.length ?? 0;
  console.log(`추가 ${added}개 / 건너뜀 ${skipped + (fresh.length - added)}개`);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
