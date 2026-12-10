// 릴레이 그림 퀴즈 자동 리허설: 가짜 참가자와 가짜 호스트가 두 라운드(정답 1, 오답 1)를 끝까지 진행하고 결과를 검증한다.
//
//   PowerShell:  $env:SUPABASE_SECRET_KEY="sb_secret_..."; npm run relay-bots
//   정리만 하기: npm run relay-bots -- --cleanup
//
// 실제 Supabase에 임시 계정(rrbot-*)을 만들고, 끝나면(또는 Ctrl+C) 계정과 이 스크립트가 만든 라운드를 지운다.
// 행사 진행 중에는 실행하지 않는다. 스테이지를 릴레이 그림 퀴즈로 옮기므로, 끝난 뒤 /host의 "기록 전체 초기화"를 누르면 깨끗해진다.
// secret key는 모든 데이터에 접근할 수 있으므로 파일에 저장하지 않는다.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
const EMAIL = /^rrbot-[a-z0-9]+@example\.com$/;
const MEMBERS = 4; // 팀당: 정답자 1 + 그리는 사람 3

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

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "  ✅" : "  ❌"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const createdRounds = new Set();

async function cleanup() {
  if (createdRounds.size) {
    await admin.from("rr_rounds").delete().in("id", [...createdRounds]);
  }
  const ids = [];
  for (let page = 1; ; page++) {
    const { users } = must(await admin.auth.admin.listUsers({ page, perPage: 200 }), "사용자 목록");
    ids.push(...users.filter((u) => EMAIL.test(u.email ?? "")).map((u) => u.id));
    if (users.length < 200) break;
  }
  for (const id of ids) must(await admin.auth.admin.deleteUser(id), "계정 삭제");
  console.log(`가짜 계정 ${ids.length}개를 삭제했습니다.`);
}

async function createBot(label, team, { isAdmin = false } = {}) {
  const email = `rrbot-${label}@example.com`;
  const password = randomUUID();
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }), `${label} 생성`);
  if (team) must(await admin.from("team_members").upsert({ user_id: user.id, team }), `${label} 팀 배정`);
  if (isAdmin) must(await admin.from("admins").insert({ user_id: user.id }), `${label} 관리자`);
  const client = createClient(url, publishable, options);
  must(await client.auth.signInWithPassword({ email, password }), `${label} 로그인`);
  must(await client.rpc("confirm_display_name", { p_name: `봇${label}` }), `${label} 이름`);
  await client.realtime.setAuth();
  return { id: user.id, label, team, client };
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

/** 비공개 채널에 들어가고 SUBSCRIBED가 될 때까지 기다린다. */
async function join(client, topic, handlers = {}) {
  const channel = client.channel(topic, { config: { private: true } });
  for (const [event, fn] of Object.entries(handlers)) channel.on("broadcast", { event }, fn);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${topic} 구독 시간 초과`)), 10000);
    channel.subscribe((status, err) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        resolve();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(timer);
        reject(new Error(`${topic} 구독 실패: ${status} ${err?.message ?? ""}`));
      }
    });
  });
  return channel;
}

// ── 그림: 차례마다 다른 도형 ─────────────────────────────────

const circle = (cx, cy, r, n = 60) =>
  Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);
const lerp = (a, b, n) => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)]);
const round4 = (pts) => pts.map(([x, y]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);

function shapesFor(seq) {
  if (seq % 3 === 1) return [circle(0.3, 0.4, 0.15), circle(0.26, 0.36, 0.01, 8), circle(0.34, 0.36, 0.01, 8)];
  if (seq % 3 === 2) return [[...lerp([0.55, 0.3], [0.85, 0.3], 20), ...lerp([0.85, 0.3], [0.85, 0.6], 20), ...lerp([0.85, 0.6], [0.55, 0.6], 20), ...lerp([0.55, 0.6], [0.55, 0.3], 20)]];
  return [lerp([0.1, 0.85], [0.5, 0.65], 25), lerp([0.5, 0.65], [0.9, 0.85], 25)];
}

/** 자기 차례 동안 선을 300ms마다 보내고, 2초마다 DB에 저장한다. */
async function drawTurn(bot, round, turn, channel, offset) {
  const nowS = () => Date.now() + offset;
  while (nowS() < Date.parse(turn.starts_at)) await sleep(50);
  const end = Date.parse(turn.ends_at) - 600;
  const shapes = shapesFor(turn.seq).map((pts, i) => ({ id: `${bot.label}-${turn.seq}-${i}`, pts: round4(pts) }));
  const total = shapes.reduce((n, s) => n + s.pts.length, 0);
  const perChunk = Math.max(1, Math.ceil((total * 300) / Math.max(end - nowS(), 500)));
  const local = [];
  let lastSave = nowS();
  let sent = 0;
  for (const shape of shapes) {
    const stroke = { id: shape.id, pts: [] };
    local.push(stroke);
    for (let i = 0; i < shape.pts.length; i += perChunk) {
      if (nowS() > end) break;
      const pts = shape.pts.slice(i, i + perChunk);
      stroke.pts.push(...pts);
      await channel.send({ type: "broadcast", event: "stroke", payload: { seq: turn.seq, chunks: [{ sid: shape.id, pts }] } });
      sent++;
      if (nowS() - lastSave > 2000) {
        lastSave = nowS();
        await bot.client.rpc("rr_save_strokes", { p_round_id: round.round_id, p_seq: turn.seq, p_strokes: local });
      }
      await sleep(300);
    }
  }
  const { error } = await bot.client.rpc("rr_save_strokes", { p_round_id: round.round_id, p_seq: turn.seq, p_strokes: local });
  if (error) console.warn(`  ${bot.label} 저장 실패: ${error.message}`);
  return { sent, points: total };
}

// ── 한 라운드 ────────────────────────────────────────────────

async function playRound({ host, members, watcher, team, verdict, offset }) {
  console.log(`\n▶ ${team}팀 라운드 (판정: ${verdict})`);
  const online = members.map((m) => m.id);
  const roundId = must(await host.client.rpc("host_rr_prepare", { p_team: team, p_online: online }), "라운드 준비");
  createdRounds.add(roundId);
  console.log("  준비됨. 대시보드에서 정답자 룰렛이 돌고 있습니다.");

  // 룰렛 중에는 참가자에게 정답자와 순서가 보이지 않아야 한다.
  const during = must(await members[0].client.rpc("rr_state"), "상태");
  check("룰렛 중 참가자에게 정답자·순서가 숨겨진다", during.guesser === null && during.turns.length === 0 && during.candidates.length === MEMBERS);

  await sleep(5500);
  const ready = must(await host.client.rpc("rr_state"), "상태");
  const byId = new Map(members.map((m) => [m.id, m]));
  const guesser = byId.get(ready.guesser.id);
  const drawers = ready.turns.map((t) => byId.get(t.user_id));
  console.log(`  정답자: ${guesser.label} / 그리기 순서: ${drawers.map((d) => d.label).join(" → ")}`);
  check("정답자와 순서가 팀원으로 구성된다", drawers.length === MEMBERS - 1 && !drawers.includes(guesser));

  await sleep(2500);
  must(await host.client.rpc("host_rr_start", { p_round_id: roundId }), "시작");
  console.log("  그리기 시작 (3-2-1).");

  // 시작 후 비밀 유지 확인
  await sleep(500);
  const secret = must(await host.client.rpc("host_rr_secret"), "제시어").word;
  const seen = await Promise.all(
    [...drawers, guesser, watcher].map(async (b) => [b.label, must(await b.client.rpc("rr_state"), "상태").word]),
  );
  check("그리는 팀원은 제시어를 받는다", seen.slice(0, drawers.length).every(([, w]) => w === secret), `제시어 “${secret}”`);
  check("정답자·다른 팀에는 제시어가 전달되지 않는다", seen.slice(drawers.length).every(([, w]) => w === null));
  check("관리자(호스트·대시보드 계정)도 rr_state로는 제시어를 받지 못한다", must(await host.client.rpc("rr_state"), "상태").word === null);

  // 정답자가 그림 채널로 몰래 보내도 막혀야 한다.
  const counts = new Map();
  const received = (payload) => counts.set(payload.seq, (counts.get(payload.seq) ?? 0) + 1);
  const watchCh = await join(watcher.client, `rr-draw:${roundId}`, { stroke: ({ payload }) => received(payload) });
  const intruderCh = await join(guesser.client, `rr-draw:${roundId}`);
  await intruderCh.send({ type: "broadcast", event: "stroke", payload: { seq: 99, chunks: [{ sid: "x", pts: [[0.5, 0.5]] }] } });

  const channels = await Promise.all(drawers.map((d) => join(d.client, `rr-draw:${roundId}`)));
  const state = must(await host.client.rpc("rr_state"), "상태");
  const stats = await Promise.all(
    drawers.map((d, i) => {
      const turn = state.turns.find((t) => t.user_id === d.id);
      console.log(`  ${turn.seq}번 ${d.label} 그리는 중…`);
      return drawTurn(d, state, turn, channels[i], offset);
    }),
  );
  await sleep(1500);

  check("그림 조각이 실시간(Broadcast)으로 구경하는 쪽에 도착한다", drawers.every((_, i) => (counts.get(i + 1) ?? 0) >= Math.max(1, Math.floor(stats[i].sent * 0.8))), `차례별 수신 ${drawers.map((_, i) => `${counts.get(i + 1) ?? 0}/${stats[i].sent}`).join(", ")}`);
  check("그리는 멤버가 아닌 정답자의 전송은 차단된다", (counts.get(99) ?? 0) === 0);

  const saved = must(await watcher.client.rpc("rr_strokes", { p_round_id: roundId }), "그림 저장본");
  check("차례마다 선이 DB에 저장된다", saved.length === drawers.length && saved.every((t, i) => t.strokes.reduce((n, s) => n + s.pts.length, 0) === stats[i].points), saved.map((t) => t.strokes.reduce((n, s) => n + s.pts.length, 0)).join("/"));

  // 답변 시간 → 판정
  const answering = must(await host.client.rpc("rr_state"), "상태");
  const wait = Date.parse(answering.answer_starts_at) - (Date.now() + offset);
  if (wait > -2000) console.log(`  정답 답변 시간까지 ${Math.max(Math.round(wait / 1000), 0)}초…`);
  await sleep(Math.max(wait, 0) + 3000);
  must(await host.client.rpc("host_rr_judge", { p_round_id: roundId, p_result: verdict }), "판정");
  const done = must(await watcher.client.rpc("rr_state"), "상태");
  check("판정 후 모든 사람에게 제시어와 결과가 공개된다", done.status === "done" && done.word === secret && done.result === verdict && done.points === (verdict === "correct" ? 25 : 0), `${done.result} ${done.points}점`);
  console.log("  대시보드에 정답 공개 연출이 나옵니다.");

  await Promise.all([watchCh, intruderCh, ...channels].map((c) => c.unsubscribe()));
  await sleep(6000);
}

async function main() {
  await cleanup();
  if (process.argv.includes("--cleanup")) return;

  let stopping = false;
  process.on("SIGINT", () => {
    if (stopping) return;
    stopping = true;
    console.log("\n정리하는 중…");
    cleanup().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
  });

  try {
    const teams = must(await admin.from("teams").select("id").eq("active", true).order("sort_order"), "팀 목록").map((t) => t.id);
    if (teams.length < 3) throw new Error("활성 팀이 3개 이상이어야 합니다.");
    const run = Date.now().toString(36);
    const host = await createBot(`host${run}`, null, { isAdmin: true });
    const teamBots = {};
    for (const team of teams.slice(0, 3)) {
      teamBots[team] = [];
      const count = team === teams[2] ? 1 : MEMBERS; // 세 번째 팀은 구경만 한다.
      for (let n = 1; n <= count; n++) teamBots[team].push(await createBot(`${team.toLowerCase()}${n}${run}`, team));
    }
    console.log(`가짜 호스트 1명, 참가자 ${Object.values(teamBots).flat().length}명 준비 완료.`);

    // 릴레이 스테이지를 진행 중으로 만든다. 다른 게임이 진행 중이면 멈춘다.
    const getState = async () => must(await host.client.rpc("get_event_state"), "행사 상태")[0];
    let s = await getState();
    if (s.phase === "live" && s.stage_id !== "relay-draw") throw new Error(`${s.title}이(가) 진행 중입니다. 끝낸 뒤 다시 실행하세요.`);
    for (let i = 0; s.stage_id !== "relay-draw" && i < 6; i++) {
      must(await host.client.rpc("host_action", { p_action: s.kind === "final" ? "prev" : "next", p_version: s.version }), "스테이지 이동");
      s = await getState();
    }
    if (s.stage_id !== "relay-draw") throw new Error("릴레이 스테이지를 찾지 못했습니다.");
    if (s.phase !== "live") must(await host.client.rpc("host_action", { p_action: "start", p_version: s.version }), "게임 시작");
    console.log("릴레이 그림 퀴즈 스테이지를 시작했습니다. 대시보드를 보세요!");
    await sleep(3000);

    const offset = await serverOffset(host.client);
    const watcherTeam = teams[2];
    const watcher = teamBots[watcherTeam][0];
    await playRound({ host, members: teamBots[teams[0]], watcher, team: teams[0], verdict: "correct", offset });
    await playRound({ host, members: teamBots[teams[1]], watcher, team: teams[1], verdict: "wrong", offset });

    const summary = must(await watcher.client.rpc("get_rr_summary"), "요약");
    const a = summary.teams.find((t) => t.team === teams[0]);
    const b = summary.teams.find((t) => t.team === teams[1]);
    console.log("\n▶ 리더보드 요약");
    check("정답 팀 1문제 25점, 오답 팀 0점으로 집계된다", a.correct === 1 && a.points === 25 && b.correct === 0 && b.points === 0, `${teams[0]}:${a.points}점 ${teams[1]}:${b.points}점`);
    check("완성된 라운드 2개가 갤러리에 있다", summary.rounds.length === 2);

    s = await getState();
    if (s.phase === "live") must(await host.client.rpc("host_action", { p_action: "end", p_version: s.version }), "게임 종료");
  } catch (e) {
    console.error("\n❌ 실패:", e.message);
    results.push({ name: e.message, ok: false });
  } finally {
    await cleanup();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n검증 ${results.length - failed.length}/${results.length} 통과${failed.length ? ` — 실패: ${failed.map((f) => f.name).join(" / ")}` : ""}`);
  console.log("대시보드는 릴레이 스테이지에 남아 있습니다. /host의 '기록 전체 초기화'로 정리하세요.");
  process.exit(failed.length ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e.message);
  await cleanup().catch(() => {});
  process.exit(1);
});
