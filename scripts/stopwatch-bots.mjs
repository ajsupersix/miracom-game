// 부하 테스트: 가짜 참가자 20명이 실제 휴대폰과 같은 주기로 요청하면서 7.77초를 하고, 스테이지 전환을 따라간다.
// 느리거나 실패한 요청, 끊긴 실시간 연결, 전환이 모두에게 도착한 시간을 기록한다. 사회자 조작은 /host에서 직접 한다.
//
//   PowerShell:  $env:SUPABASE_SECRET_KEY="sb_secret_..."; npm run stopwatch-bots
//   인원 바꾸기: $env:BOTS="40"
//   정리만 하기: npm run stopwatch-bots -- --cleanup
//
// 실제 Supabase에 임시 계정을 만들고, 종료(Ctrl+C)할 때 기록과 함께 지운다. 행사 중에는 실행하지 않는다.
// secret key는 모든 데이터에 접근할 수 있으므로 파일에 저장하지 않는다.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
const COUNT = Number(process.env.BOTS ?? 20);
const GAME = "stopwatch-777";
const SLOW_MS = 2000;
const REPORT_MS = 10_000;
const EMAIL = /^swbot-\d{3}@example\.com$/;

if (!url || !publishable || !secret) {
  console.error("SUPABASE_SECRET_KEY 환경 변수와 .env.local의 Supabase 설정이 필요합니다.");
  process.exit(1);
}

const options = { auth: { persistSession: false, autoRefreshToken: true } };
const admin = createClient(url, secret, options);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clock = () => new Date().toLocaleTimeString("ko-KR", { hour12: false });
const log = (text) => console.log(`[${clock()}] ${text}`);
const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

// ── 측정 ─────────────────────────────────────────────────

const stats = new Map(); // 요청 이름 → { times, errors, lastError }
const pending = new Map(); // 아직 응답이 없는 요청 → { name, at }
let realtimeProblems = 0;
let stopping = false;

/** 요청 하나를 보내고 걸린 시간과 오류를 기록한다. */
async function timed(name, request) {
  const key = Symbol();
  const at = Date.now();
  pending.set(key, { name, at });
  let result;
  try {
    result = await request;
  } catch (e) {
    result = { data: null, error: e };
  }
  pending.delete(key);
  const entry = stats.get(name) ?? { times: [], errors: 0, lastError: "" };
  stats.set(name, entry);
  entry.times.push(Date.now() - at);
  if (result.error) {
    entry.errors++;
    entry.lastError = result.error.message;
  }
  return result;
}

function report() {
  console.log(`\n── ${clock()} 요청 현황 (지금까지 누적) ──`);
  for (const [name, { times, errors, lastError }] of [...stats].sort()) {
    const sorted = [...times].sort((a, b) => a - b);
    const p95 = sorted[Math.floor((sorted.length - 1) * 0.95)];
    const slow = sorted.filter((t) => t > SLOW_MS).length;
    console.log(
      `  ${name.padEnd(18)} ${String(times.length).padStart(5)}건  보통 95% ${p95}ms 이하, 최대 ${sorted.at(-1)}ms` +
        (slow ? `  느림 ${slow}` : "") +
        (errors ? `  실패 ${errors} (${lastError})` : ""),
    );
  }
  const stuck = [...pending.values()].filter((p) => Date.now() - p.at > SLOW_MS);
  if (stuck.length) {
    const oldest = Math.max(...stuck.map((p) => Date.now() - p.at));
    console.log(`  ! 응답 대기 중 ${stuck.length}건, 가장 오래된 것 ${(oldest / 1000).toFixed(1)}초`);
  }
  if (realtimeProblems) console.log(`  ! 실시간 연결 오류·끊김 ${realtimeProblems}회`);
}

// ── 봇 ───────────────────────────────────────────────────

/** 이 스크립트가 만든 계정만 지운다. 팀 배정과 도전 기록은 함께 삭제된다. */
async function cleanup() {
  const ids = [];
  for (let page = 1; ; page++) {
    const { users } = must(await admin.auth.admin.listUsers({ page, perPage: 200 }), "사용자 목록");
    ids.push(...users.filter((u) => EMAIL.test(u.email ?? "")).map((u) => u.id));
    if (users.length < 200) break;
  }
  for (const id of ids) must(await admin.auth.admin.deleteUser(id), "계정 삭제");
  console.log(`가짜 참가자 ${ids.length}명을 삭제했습니다.`);
}

async function createBot(n, team) {
  const label = String(n).padStart(3, "0");
  const email = `swbot-${label}@example.com`;
  const password = randomUUID();
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }), `${label} 생성`);
  must(await admin.from("team_members").upsert({ user_id: user.id, team }), `${label} 팀 배정`);
  const client = createClient(url, publishable, options);
  must(await client.auth.signInWithPassword({ email, password }), `${label} 로그인`);
  must(await client.rpc("confirm_display_name", { p_name: `봇 ${label}` }), `${label} 이름`);
  return { label, client, state: null, played: "" };
}

const transitions = new Map(); // 상태 version → { at, seen }

/** 행사 상태를 읽는다. 바뀐 상태가 모든 봇에게 도착하면 걸린 시간을 남긴다. */
async function loadState(bot) {
  const { data } = await timed("get_event_state", bot.client.rpc("get_event_state").single());
  if (!data || (bot.state && data.version <= bot.state.version)) return;
  const first = !bot.state;
  bot.state = data;
  if (first) return;

  let t = transitions.get(data.version);
  if (!t) {
    t = { at: Date.now(), seen: 0 };
    transitions.set(data.version, t);
    log(`전환 감지: ${data.title ?? data.kind} / ${data.phase}${data.revealed ? " / 결과 공개" : ""}`);
    setTimeout(() => {
      if (t.seen < COUNT) log(`! 전환 10초 뒤에도 ${COUNT - t.seen}명이 새 상태를 받지 못했습니다.`);
    }, 10_000);
  }
  if (++t.seen === COUNT) log(`  ${COUNT}명 모두 받음 (첫 번째 이후 ${Date.now() - t.at}ms)`);

  // 실제 화면은 상태가 바뀌면 점수를 다시 읽고, 결과 화면에서는 순위도 읽는다.
  void timed("get_team_scores", bot.client.rpc("get_team_scores"));
  if (data.game_id === GAME && data.revealed) void ranking(bot);
}

const ranking = (bot) => timed("get_game_ranking", bot.client.rpc("get_game_ranking", { p_game_id: GAME }));

/** 휴대폰 화면 하나가 열려 있는 동안의 실시간 구독과 주기 조회 */
async function openScreen(bot) {
  await bot.client.realtime.setAuth();
  const watch = (name, table, onChange) =>
    bot.client
      .channel(`${name}:${randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, onChange)
      .subscribe((status, error) => {
        if (stopping || status === "SUBSCRIBED") return;
        if (realtimeProblems++ < 10) log(`! 봇 ${bot.label} ${name} 채널 ${status} ${error?.message ?? ""}`);
      });
  watch("event", "event_state", () => void loadState(bot));
  watch("teams", "teams", () => {});
  watch("event-info", "event_info", () => {});

  const every = (ms, fn) => setTimeout(() => (fn(), setInterval(fn, ms)), Math.random() * ms);
  every(3000, () => void loadState(bot));
  every(5000, () => void timed("get_teams", bot.client.rpc("get_teams")));
  every(10_000, () => void timed("event_info", bot.client.from("event_info").select("entry_open").maybeSingle()));
  every(15_000, () => void timed("touch_seen", bot.client.rpc("touch_seen")));
  await loadState(bot);
}

/** 7.77초 게임이 열려 있으면 한 번 도전한다. */
async function play(bot) {
  while (!stopping) {
    await sleep(500);
    const s = bot.state;
    const key = `${s?.stage_id}:${s?.reset_no}`;
    if (s?.game_id !== GAME || s.phase !== "live" || bot.played === key) continue;
    bot.played = key;
    await sleep(Math.random() * 5000); // 사람마다 누르는 시점이 다르다.
    const started = await timed("start_attempt", bot.client.rpc("start_attempt", { p_game_id: GAME }).single());
    if (started.error) continue;
    const at = Date.now();
    await sleep(7500 + Math.random() * 600);
    await timed(
      "stop_attempt",
      bot.client.rpc("stop_attempt", { p_attempt_id: started.data.attempt_id, p_client_ms: Date.now() - at }).single(),
    );
  }
}

async function main() {
  await cleanup();
  if (process.argv.includes("--cleanup")) return;

  process.on("SIGINT", () => {
    if (stopping) return;
    stopping = true;
    report();
    console.log("\n정리하는 중…");
    cleanup()
      .then(() => process.exit(0))
      .catch((e) => {
        console.error(e.message, "\n`npm run stopwatch-bots -- --cleanup`으로 다시 정리해 주세요.");
        process.exit(1);
      });
  });

  try {
    const teams = must(await admin.from("teams").select("id").eq("active", true).order("sort_order"), "팀 목록");
    const bots = [];
    for (let n = 1; n <= COUNT; n++) bots.push(await createBot(n, teams[(n - 1) % teams.length].id));
    console.log(`가짜 참가자 ${bots.length}명 준비 완료. 화면을 여는 중…`);
    await Promise.all(bots.map(openScreen));
    console.log("/host에서 7.77 스탑워치를 시작 → 종료 → 결과 공개 → 다음 스테이지 순서로 진행하세요.");
    console.log("끝내려면 Ctrl+C. (마지막 요약을 보여 주고 봇을 삭제합니다.)");
    setInterval(report, REPORT_MS);
    await Promise.all(bots.map(play));
  } catch (e) {
    console.error(e.message);
    await cleanup();
    process.exit(1);
  }
}

await main();
