// 줄다리기 리허설: 활성 팀마다 가짜 참가자 5명이 무작위 속도로 연타한다. (경기에 나온 두 팀의 봇만 참여한다.)
//
//   PowerShell:  $env:SUPABASE_SECRET_KEY="sb_secret_..."; npm run bots
//   정리만 하기: npm run bots -- --cleanup
//
// 실제 Supabase에 임시 계정을 만들고, 종료(Ctrl+C)할 때 지운다. 행사 중에는 실행하지 않는다.
// secret key는 모든 데이터에 접근할 수 있으므로 파일에 저장하지 않는다.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
const PER_TEAM = 5;
const SEND_MS = 400;
const EMAIL = /^tugbot-[a-z]\d{2}@example\.com$/;

if (!url || !publishable || !secret) {
  console.error("SUPABASE_SECRET_KEY 환경 변수와 .env.local의 Supabase 설정이 필요합니다.");
  process.exit(1);
}

const options = { auth: { persistSession: false, autoRefreshToken: true } };
const admin = createClient(url, secret, options);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

/** 이 스크립트가 만든 계정만 지운다. 팀 배정과 탭 기록은 함께 삭제된다. */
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

async function createBot(team, n) {
  const label = `${team}${String(n).padStart(2, "0")}`;
  const email = `tugbot-${label.toLowerCase()}@example.com`;
  const password = randomUUID();
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }), `${label} 생성`);
  must(await admin.from("team_members").upsert({ user_id: user.id, team }), `${label} 팀 배정`);
  const client = createClient(url, publishable, options);
  must(await client.auth.signInWithPassword({ email, password }), `${label} 로그인`);
  must(await client.rpc("confirm_display_name", { p_name: `봇 ${label}` }), `${label} 이름`);
  return { label, team, client };
}

async function serverOffset(client) {
  let best = { rtt: Infinity, offset: 0 };
  for (let i = 0; i < 5; i++) {
    const sent = Date.now();
    const now = must(await client.rpc("server_now"), "서버 시각");
    const received = Date.now();
    if (received - sent < best.rtt) best = { rtt: received - sent, offset: Date.parse(now) - (sent + received) / 2 };
  }
  return best.offset;
}

/** 한 명의 한 판. 속도는 사람마다 다르고, 팀 흐름이 출렁여 우세한 팀이 바뀐다. */
async function playBot(bot, round, offset) {
  if (bot.team !== round.team_a && bot.team !== round.team_b) return; // 응원만 한다.
  const { error } = await bot.client.rpc("tug_join", { p_round_id: round.round_id });
  if (error) return console.warn(`${bot.label} 참여 실패: ${error.message}`);

  const buckets = Array(round.duration_s).fill(0);
  const start = Date.parse(round.starts_at);
  const end = Date.parse(round.ends_at);
  const base = 3 + Math.random() * 8; // 초당 3~11회
  // 경기의 왼쪽 팀과 오른쪽 팀이 번갈아 우세하도록 위상을 반대로 둔다.
  const phase = (bot.team === round.team_a ? 0 : Math.PI) + Math.random();
  let pending = 0;
  let last = Date.now() + offset;
  let sentAt = 0;

  while (true) {
    await sleep(80 + Math.random() * 40);
    const now = Date.now() + offset;
    if (now >= start && now < end) {
      const rate = Math.max(0, base + 4 * Math.sin((now - start) / 1500 + phase));
      pending += (rate * (now - Math.max(last, start))) / 1000;
      const i = Math.floor((now - start) / 1000);
      const taps = Math.floor(pending);
      pending -= taps;
      buckets[i] = Math.min(round.max_taps_per_sec, buckets[i] + taps);
    }
    last = now;
    if (now >= start && (now - sentAt >= SEND_MS || now >= end)) {
      sentAt = now;
      const { error } = await bot.client.rpc("tug_submit", { p_round_id: round.round_id, p_buckets: buckets });
      if (error) {
        if (!error.message.includes("ROUND_CLOSED")) console.warn(`${bot.label} 전송 실패: ${error.message}`);
        return;
      }
      if (now >= end) return;
    }
  }
}

async function main() {
  await cleanup();
  if (process.argv.includes("--cleanup")) return;

  let stopping = false;
  process.on("SIGINT", () => {
    if (stopping) return;
    stopping = true;
    console.log("\n정리하는 중…");
    cleanup()
      .then(() => process.exit(0))
      .catch((e) => {
        console.error(e.message, "\n`npm run bots -- --cleanup`으로 다시 정리해 주세요.");
        process.exit(1);
      });
  });

  try {
    const bots = [];
    const teams = must(await admin.from("teams").select("id").eq("active", true).order("sort_order"), "팀 목록");
    for (const { id: team } of teams) {
      for (let n = 1; n <= PER_TEAM; n++) bots.push(await createBot(team, n));
    }
    console.log(`가짜 참가자 ${bots.length}명 준비 완료.`);
    console.log("/host에서 대진을 정하고 팀 줄다리기 스테이지의 [경기 시작]을 누르세요. 끝내려면 Ctrl+C.");

    const offset = await serverOffset(bots[0].client);
    let played = "";
    while (!stopping) {
      const { data: round } = await bots[0].client.rpc("tug_state");
      if (round?.status === "running" && round.round_id !== played && Date.now() + offset < Date.parse(round.ends_at)) {
        played = round.round_id;
        console.log(`경기 시작! (${round.match_slot ?? "-"}: ${round.team_a} vs ${round.team_b})`);
        const watch = setInterval(async () => {
          const { data: s } = await bots[0].client.rpc("tug_state");
          if (s) console.log(`  ${s.team_a} ${s.a_taps} (${s.a_players}명)  :  ${s.team_b} ${s.b_taps} (${s.b_players}명)`);
        }, 1000);
        await Promise.all(bots.map((bot) => playBot(bot, round, offset)));
        clearInterval(watch);
        console.log("전송 완료. 결과는 대시보드에서 확인하세요. 다음 경기를 시작하면 이어서 참여합니다.");
      }
      await sleep(500);
    }
  } catch (e) {
    console.error(e.message);
    await cleanup();
    process.exit(1);
  }
}

await main();
