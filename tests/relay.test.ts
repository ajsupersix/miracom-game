import type { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";
import { A, B, createDb } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";
const A2 = "00000000-0000-0000-0000-0000000000a2";
const A3 = "00000000-0000-0000-0000-0000000000a3";
const A4 = "00000000-0000-0000-0000-0000000000a4";
const B2 = "00000000-0000-0000-0000-0000000000b2";
const TEAM_A = [A, A2, A3, A4];

let t: Awaited<ReturnType<typeof createDb>>;
let db: PGlite;
let as: typeof t.as;

type State = {
  round_id: string;
  status: string;
  role: string;
  word: string | null;
  team: string;
  round_no: number;
  result: string | null;
  points: number;
  answer_starts_at: string;
  answer_ends_at: string;
  guesser: { id: string; name: string } | null;
  announce_at: string;
  candidates: string[];
  turns: { seq: number; user_id: string; starts_at: string; ends_at: string; status: string }[];
};

const state = async (uid: string) => (await as<{ s: State | null }>(uid, "select rr_state() as s", []))[0].s;
const prepare = async (team = "A", online: string[] = TEAM_A) =>
  (await as<{ id: string }>(HOST, "select host_rr_prepare($1, $2) as id", [team, online]))[0].id;
const start = (round: string) => as(HOST, "select host_rr_start($1)", [round]);
const judge = (round: string, result: string) => as(HOST, "select host_rr_judge($1, $2)", [round, result]);
const secret = async () => (await as<{ s: { word: string } | null }>(HOST, "select host_rr_secret() as s"))[0].s;
const overview = async () =>
  (await as<{ o: { teams: { team: string; done: number; correct: number; points: number }[] } }>(
    HOST,
    "select host_rr_overview() as o",
  ))[0].o;
const secs = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 1000);
/** 라운드가 시작된 지 seconds초가 지난 것처럼 시각을 앞으로 당긴다. */
const elapse = (round: string, seconds: number) =>
  db.exec(`
    update rr_turns set starts_at = starts_at - interval '${seconds} seconds', ends_at = ends_at - interval '${seconds} seconds'
     where round_id = '${round}';
    update rr_rounds set starts_at = starts_at - interval '${seconds} seconds',
      answer_starts_at = answer_starts_at - interval '${seconds} seconds',
      answer_ends_at = answer_ends_at - interval '${seconds} seconds' where id = '${round}';`);

beforeEach(async () => {
  t = await createDb();
  ({ db, as } = t);
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.addUser(A2, "에이둘", "A");
  await t.addUser(A3, "에이셋", "A");
  await t.addUser(A4, "에이넷", "A");
  await t.addUser(B, "비이", "B");
  await t.addUser(B2, "비이둘", "B");
  await db.query("insert into admins values ($1)", [HOST]);
  await t.setStage("relay-draw", "live");
});

describe("라운드 준비", () => {
  it("접속 중인 팀원만으로 정답자 1명과 그리기 순서를 정한다 (정답자는 순서에서 제외)", async () => {
    const round = await prepare("A", [A, A2, A3, B, HOST]); // A4는 접속 안 함, B·HOST는 다른 팀·관리자
    const s = (await state(HOST))!;
    expect(s.round_id).toBe(round);
    expect(s.status).toBe("ready");
    const drawers = s.turns.map((x) => x.user_id);
    expect(new Set([s.guesser!.id, ...drawers])).toEqual(new Set([A, A2, A3]));
    expect(drawers).toHaveLength(2);
    expect(drawers).not.toContain(s.guesser!.id);
    expect(s.turns.map((x) => x.seq)).toEqual([1, 2]);
  });

  it("접속자가 둘 미만이거나, 게임이 진행 중이 아니거나, 다른 라운드가 있으면 거부한다", async () => {
    await expect(prepare("A", [A])).rejects.toThrow("NOT_ENOUGH_PLAYERS");
    await t.setStage("relay-draw", "ready");
    await expect(prepare()).rejects.toThrow("STAGE_NOT_LIVE");
    await t.setStage("relay-draw", "live");
    await prepare();
    await expect(prepare("B", [B, B2])).rejects.toThrow("ROUND_ACTIVE");
    await expect(as(A, "select host_rr_prepare('A', $1)", [TEAM_A])).rejects.toThrow("NOT_ADMIN");
  });

  it("접속 목록 없이(null) 준비하면 접속 확인 없이 팀원 전체에서 뽑는다", async () => {
    await as(HOST, "select host_rr_prepare('A', null)");
    const s = (await state(HOST))!;
    expect(new Set([s.guesser!.id, ...s.turns.map((x) => x.user_id)])).toEqual(new Set(TEAM_A));
  });

  it("정답자 다시 추첨은 시작 전에만 되고, 순서와 정답자는 접속자 안에서 바뀐다", async () => {
    const round = await prepare();
    await as(HOST, "select host_rr_redraw($1, $2)", [round, [A, A2]]);
    const s = (await state(HOST))!;
    expect(new Set([s.guesser!.id, ...s.turns.map((x) => x.user_id)])).toEqual(new Set([A, A2]));
    await start(round);
    await expect(as(HOST, "select host_rr_redraw($1, $2)", [round, TEAM_A])).rejects.toThrow("INVALID_ACTION");
  });
});

describe("제시어 비밀 유지", () => {
  it("룰렛 연출 5초 동안은 정답자와 순서를 호스트만 안다", async () => {
    await prepare();
    const host = (await state(HOST))!;
    const drawer = host.turns[0].user_id;
    expect(host.guesser).not.toBeNull();
    for (const uid of [drawer, host.guesser!.id, B]) {
      const s = (await state(uid))!;
      expect(s).toMatchObject({ guesser: null, turns: [], role: "other" });
      expect(s.candidates).toHaveLength(4); // 룰렛에 돌릴 이름만 보인다
    }
    await db.exec("update rr_rounds set announce_at = clock_timestamp() - interval '1 second'");
    expect((await state(host.guesser!.id))!.role).toBe("guesser");
    expect((await state(drawer))!.role).toBe("drawer");
    expect((await state(drawer))!.turns).toHaveLength(3);
  });

  it("테이블은 직접 읽을 수 없다", async () => {
    await prepare();
    for (const table of ["rr_words", "rr_rounds", "rr_turns", "rr_settings"]) {
      await expect(as(A, `select * from ${table}`)).rejects.toThrow(/permission denied/);
      await expect(as(HOST, `select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
  });

  it("시작 전에는 아무도 못 보고, 진행 중에는 그리는 팀원만 보며, 호스트는 별도 함수로만 본다", async () => {
    const round = await prepare();
    const ready = (await state(HOST))!;
    const drawer = ready.turns[0].user_id;
    const guesser = ready.guesser!.id;
    for (const uid of [drawer, guesser, B, HOST]) expect((await state(uid))!.word).toBeNull();
    expect((await secret())!.word).toBeTruthy();

    await start(round);
    const word = (await secret())!.word;
    expect((await state(drawer))!.word).toBe(word);
    expect((await state(drawer))!.role).toBe("drawer");
    expect((await state(guesser))!.word).toBeNull();
    expect((await state(guesser))!.role).toBe("guesser");
    expect((await state(B))!.word).toBeNull();
    expect((await state(HOST))!.word).toBeNull(); // 대시보드 계정이 관리자여도 새지 않는다

    await judge(round, "correct");
    for (const uid of [guesser, B, HOST]) expect((await state(uid))!.word).toBe(word);
  });

  it("호스트가 아니면 host_rr_secret을 쓸 수 없다", async () => {
    await prepare();
    await expect(as(A, "select host_rr_secret()")).rejects.toThrow("NOT_ADMIN");
  });
});

describe("시각표", () => {
  it("3-2-1 뒤 차례대로 1인당 10초, 마지막 뒤에 답변 10초", async () => {
    const round = await prepare("A", [A, A2, A3, A4]); // 정답자 1 + 그리는 사람 3
    await start(round);
    const s = (await state(HOST))!;
    expect(s.turns).toHaveLength(3);
    s.turns.forEach((x) => expect(secs(x.starts_at, x.ends_at)).toBe(10));
    expect(secs(s.turns[0].ends_at, s.turns[1].starts_at)).toBe(0);
    expect(s.answer_starts_at).toBe(s.turns[2].ends_at);
    expect(secs(s.answer_starts_at, s.answer_ends_at)).toBe(10);
    const wait = secs(new Date().toISOString(), s.turns[0].starts_at);
    expect(wait).toBeGreaterThanOrEqual(3);
    expect(wait).toBeLessThanOrEqual(4);
  });

  it("그리는 사람이 1명뿐이면 시간이 2배다", async () => {
    const round = await prepare("A", [A, A2]);
    await start(round);
    const s = (await state(HOST))!;
    expect(s.turns).toHaveLength(1);
    expect(secs(s.turns[0].starts_at, s.turns[0].ends_at)).toBe(20);
  });

  it("접속이 끊긴 차례를 넘기면 뒤 차례와 답변 시간이 앞당겨진다", async () => {
    const round = await prepare("A", [A, A2, A3, A4]);
    await start(round);
    await elapse(round, 6); // 첫 차례 2초째
    const before = (await state(HOST))!;
    await as(HOST, "select host_rr_skip_turn($1)", [round]);
    const after = (await state(HOST))!;
    expect(after.turns[0].status).toBe("skipped");
    expect(secs(after.turns[0].starts_at, after.turns[0].ends_at)).toBeLessThan(
      secs(before.turns[0].starts_at, before.turns[0].ends_at),
    );
    expect(after.turns[1].starts_at).toBe(after.turns[0].ends_at);
    expect(secs(after.turns[1].starts_at, after.turns[1].ends_at)).toBe(10);
    expect(secs(after.turns[2].ends_at, after.answer_starts_at)).toBe(0);
    expect(Date.parse(after.answer_ends_at)).toBeLessThan(Date.parse(before.answer_ends_at));
  });

  it("모든 차례가 끝난 뒤에는 넘길 수 없다", async () => {
    const round = await prepare("A", [A, A2]);
    await start(round);
    await elapse(round, 30);
    await expect(as(HOST, "select host_rr_skip_turn($1)", [round])).rejects.toThrow("INVALID_ACTION");
  });
});

describe("그림 저장", () => {
  const stroke = [{ id: "s1", pts: [[0.1, 0.2], [0.3, 0.4]] }];
  const save = (uid: string, round: string, seq: number, strokes: unknown = stroke) =>
    as(uid, "select rr_save_strokes($1, $2, $3)", [round, seq, JSON.stringify(strokes)]);

  it("내 차례의 선만 저장하고 누구나 불러올 수 있다", async () => {
    const round = await prepare("A", [A, A2, A3]);
    await start(round);
    const s = (await state(HOST))!;
    const [first, second] = s.turns.map((x) => x.user_id);
    await expect(save(first, round, 1)).rejects.toThrow("NOT_YOUR_TURN"); // 아직 시작 전
    await elapse(round, 4);
    await save(first, round, 1);
    await expect(save(second, round, 1)).rejects.toThrow("NOT_YOUR_TURN"); // 남의 차례
    await expect(save(s.guesser!.id, round, 1)).rejects.toThrow("NOT_YOUR_TURN");
    const rows = await as<{ r: { seq: number; strokes: unknown }[] }>(B, "select rr_strokes($1) as r", [round]);
    expect(rows[0].r[0]).toMatchObject({ seq: 1, strokes: stroke });
  });

  it("끝난 뒤 3초가 지나면 받지 않고, 너무 큰 데이터는 거부한다", async () => {
    const round = await prepare("A", [A, A2, A3]);
    await start(round);
    const first = (await state(HOST))!.turns[0].user_id;
    await elapse(round, 4);
    const big = [{ id: "x", pts: Array.from({ length: 30000 }, () => [0.123456, 0.654321]) }];
    await expect(save(first, round, 1, big)).rejects.toThrow("TOO_LARGE");
    await expect(save(first, round, 1, { not: "array" })).rejects.toThrow("INVALID_STROKES");
    await elapse(round, 20);
    await expect(save(first, round, 1)).rejects.toThrow("NOT_YOUR_TURN");
  });
});

describe("실시간 보내기 권한", () => {
  const send = async (uid: string, round: string) => {
    await db.query("select set_config('test.topic', $1, false)", [`rr-draw:${round}`]);
    return as(uid, "insert into realtime.messages (topic, extension, event, payload) values ($1, 'broadcast', 'stroke', '{}')", [
      `rr-draw:${round}`,
    ]);
  };

  it("진행 중인 라운드의 그리기 멤버만 그림을 보낼 수 있다", async () => {
    const round = await prepare("A", [A, A2, A3]);
    const s = (await state(HOST))!;
    await expect(send(s.turns[0].user_id, round)).rejects.toThrow(/row-level security/); // 시작 전
    await start(round);
    await send(s.turns[0].user_id, round);
    await send(s.turns[1].user_id, round);
    await expect(send(s.guesser!.id, round)).rejects.toThrow(/row-level security/);
    await expect(send(B, round)).rejects.toThrow(/row-level security/);
    await expect(send(HOST, round)).rejects.toThrow(/row-level security/);
  });

  it("상태 방송은 클라이언트가 보낼 수 없다", async () => {
    await db.query("select set_config('test.topic', 'rr', false)");
    await expect(
      as(A, "insert into realtime.messages (topic, extension, event, payload) values ('rr', 'broadcast', 'state', '{}')"),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("판정과 점수", () => {
  it("정답은 25점, 오답·반칙은 0점이다", async () => {
    let round = await prepare();
    await start(round);
    await judge(round, "correct");
    expect(await state(HOST)).toMatchObject({ status: "done", result: "correct", points: 25 });
    round = await prepare();
    await start(round);
    await judge(round, "foul");
    expect(await state(HOST)).toMatchObject({ result: "foul", points: 0 });
    await expect(judge(round, "correct")).rejects.toThrow("INVALID_ACTION");
    await expect(judge(await prepare("B", [B, B2]), "아무거나")).rejects.toThrow("INVALID_RESULT");
    await expect(as(A, "select host_rr_judge($1, 'correct')", [round])).rejects.toThrow("NOT_ADMIN");
  });

  it("점수는 설정으로 바꾸고, 팀마다 정해진 횟수까지만 진행한다", async () => {
    await as(HOST, "select host_rr_set_settings(10, 10, 2, 40, $1)", [["easy", "normal"]]);
    for (const expected of [40, 0]) {
      const round = await prepare();
      await start(round);
      await judge(round, expected ? "correct" : "wrong");
    }
    await expect(prepare()).rejects.toThrow("TEAM_FINISHED");
    expect((await overview()).teams.find((x) => x.team === "A")).toMatchObject({ done: 2, correct: 1, points: 40 });
    await prepare("B", [B, B2]); // 다른 팀은 계속 진행할 수 있다
  });

  it("건너뛰기는 점수 없이 횟수에 세지 않고, 시작 전이면 단어도 다시 쓸 수 있다", async () => {
    const first = await prepare();
    const word = (await secret())!.word;
    await judge(first, "skipped"); // 시작 전: 취소
    const second = await prepare();
    await start(second);
    await judge(second, "skipped"); // 진행 중: 단어는 소진
    expect((await overview()).teams.find((x) => x.team === "A")).toMatchObject({ done: 0, correct: 0 });
    const third = await prepare();
    expect((await state(HOST))!.round_no).toBe(1);
    expect(third).not.toBe(second);
    expect(word).toBeTruthy();
  });

  it("같은 차수는 같은 차수는 같은 난이도, 쓴 단어는 다시 나오지 않는다", async () => {
    await as(HOST, "select host_rr_set_settings(10, 10, 3, 25, $1)", [["easy", "normal"]]);
    const seen: string[] = [];
    for (const team of ["A", "B"]) {
      const online = team === "A" ? TEAM_A : [B, B2];
      for (let no = 1; no <= 2; no++) {
        const round = await prepare(team, online);
        const word = (await secret())!.word;
        const { rows } = await db.query<{ difficulty: string }>(
          "select difficulty from rr_words where word = $1",
          [word],
        );
        expect(rows[0].difficulty).toBe(no === 1 ? "easy" : "normal");
        seen.push(word);
        await start(round);
        await judge(round, "wrong");
      }
    }
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("다른 단어는 같은 라운드에서 방금 버린 단어를 다시 뽑지 않는다", async () => {
    const round = await prepare();
    const first = (await secret())!.word;
    await as(HOST, "select host_rr_other_word($1)", [round]);
    expect((await secret())!.word).not.toBe(first);
    // 난이도의 단어를 모두 쓰면 NO_WORD
    await db.exec("delete from rr_words where difficulty = 'easy' and word <> '" + (await secret())!.word + "' and word <> '" + first + "'");
    await expect(as(HOST, "select host_rr_other_word($1)", [round])).rejects.toThrow("NO_WORD");
  });

  it("공개하면 정답 수가 팀 점수에 반영된다 (승자 지정 없이 공개 가능)", async () => {
    const round = await prepare();
    await start(round);
    await judge(round, "correct");
    const version = async () => (await as<{ version: number }>(HOST, "select version from event_state"))[0].version;
    await as(HOST, "select host_action('end', $1)", [await version()]);
    await as(HOST, "select host_action('reveal', $1)", [await version()]);
    const scores = await as<{ team: string; points: number }>(A, "select * from get_team_scores()");
    expect(scores.find((x) => x.team === "A")?.points).toBe(25);
    expect(scores.find((x) => x.team === "B")?.points).toBe(0);
    const games = await as<{ game_id: string; team: string; points: number }>(A, "select * from get_team_game_scores()");
    expect(games.find((x) => x.game_id === "relay-draw" && x.team === "A")?.points).toBe(25);
  });

  it("종료하면 진행 중인 라운드는 취소되고, 전체 초기화하면 기록이 지워진다", async () => {
    const round = await prepare();
    await start(round);
    const version = async () => (await as<{ version: number }>(HOST, "select version from event_state"))[0].version;
    await as(HOST, "select host_action('end', $1)", [await version()]);
    expect(await state(HOST)).toBeNull();
    await as(HOST, "select host_reset_all()");
    expect((await db.query("select count(*)::int as n from rr_rounds")).rows[0]).toEqual({ n: 0 });
    expect((await db.query("select count(*)::int as n from rr_words")).rows[0]).not.toEqual({ n: 0 });
  });
});

describe("단어 관리", () => {
  it("여러 단어를 일괄 등록하고(중복·공백 정리), 쓰지 않은 단어만 지운다", async () => {
    const added = await as<{ n: number }>(HOST, "select host_rr_add_words($1, 'normal') as n", [
      ["  기린 ", "코끼리", "기린", "", "사과"],
    ]);
    expect(added[0].n).toBe(2); // 기린, 코끼리 (사과는 이미 있음)
    const words = await as<{ id: string; word: string; difficulty: string; used: boolean }>(
      HOST,
      "select * from host_rr_words()",
    );
    const giraffe = words.find((w) => w.word === "기린")!;
    expect(giraffe.difficulty).toBe("normal");
    await as(HOST, "select host_rr_set_difficulty($1, 'easy')", [giraffe.id]);
    await as(HOST, "select host_rr_delete_word($1)", [giraffe.id]);
    await expect(as(HOST, "select host_rr_add_words($1, '아주어려움')", [["x"]])).rejects.toThrow("INVALID_WORDS");
    await expect(as(A, "select host_rr_add_words($1, 'easy')", [["x"]])).rejects.toThrow("NOT_ADMIN");

    await prepare();
    const used = (await as<{ id: string; used: boolean }>(HOST, "select id, used from host_rr_words()")).find((w) => w.used)!;
    await expect(as(HOST, "select host_rr_delete_word($1)", [used.id])).rejects.toThrow("WORD_IN_USE");
  });

  it("설정을 저장하면 값이 바뀐다", async () => {
    await as(HOST, "select host_rr_set_settings(20, 15, 3, 40, $1)", [["normal"]]);
    const [s] = (await db.query("select draw_seconds, answer_seconds, rounds_per_team, points from rr_settings")).rows;
    expect(s).toEqual({ draw_seconds: 20, answer_seconds: 15, rounds_per_team: 3, points: 40 });
  });

  it("설정 값 범위를 검사한다", async () => {
    await expect(as(HOST, "select host_rr_set_settings(1, 10, 2, 25, $1)", [["easy"]])).rejects.toThrow("INVALID_SETTINGS");
    await expect(as(HOST, "select host_rr_set_settings(10, 10, 2, 25, $1)", [["어려움"]])).rejects.toThrow("INVALID_SETTINGS");
    await expect(as(A, "select host_rr_set_settings(10, 10, 2, 25, $1)", [["easy"]])).rejects.toThrow("NOT_ADMIN");
  });
});

describe("리더보드 요약", () => {
  it("판정이 끝난 라운드의 단어와 참여자를 보여 준다", async () => {
    const round = await prepare("A", [A, A2, A3]);
    await start(round);
    const word = (await secret())!.word;
    await judge(round, "correct");
    const rows = await as<{ s: { rounds: { team: string; word: string; drawers: string[] }[]; teams: { correct: number }[] } }>(
      B,
      "select get_rr_summary() as s",
    );
    expect(rows[0].s.rounds).toHaveLength(1);
    expect(rows[0].s.rounds[0]).toMatchObject({ team: "A", word });
    expect(rows[0].s.rounds[0].drawers).toHaveLength(2);
    expect(rows[0].s.teams[0].correct).toBe(1);
  });
});

describe("속담 제시어와 단계별 힌트", () => {
  const PROVERB = "고래 싸움에 새우 등 터진다";
  type Hint = { level: number; words: { len: number; first: string | null }[] } | null;
  const hint = async (uid: string) =>
    (await as<{ h: Hint; l: number }>(uid, "select (rr_state()->'hint') as h, (rr_state()->>'hint_level')::int as l"))[0];
  const setHint = (round: string, level: number) => as(HOST, "select host_rr_hint($1, $2)", [round, level]);

  /** 쉬움 단어를 속담 하나로 만든다. */
  async function proverbRound() {
    await db.exec(`delete from rr_words where difficulty = 'easy'; insert into rr_words (word, difficulty) values ('${PROVERB}', 'easy')`);
    const round = await prepare();
    await start(round);
    return round;
  }

  it("20자를 넘는 속담도 등록되고, 띄어쓰기는 그대로(연속 공백만 하나로) 저장된다", async () => {
    const long = "가는  말이 고와야 오는 말이 곱다 한다 하더라";
    const added = await as<{ n: number }>(HOST, "select host_rr_add_words($1, 'normal') as n", [[long, "x".repeat(41)]]);
    expect(added[0].n).toBe(1);
    const rows = await db.query<{ word: string }>("select word from rr_words where word like '가는%'");
    expect(rows.rows[0].word).toBe("가는 말이 고와야 오는 말이 곱다 한다 하더라");
    expect(rows.rows[0].word.length).toBeGreaterThan(20);
  });

  it("호스트가 올리기 전에는 힌트가 없고, 1단계는 덩어리별 글자 수만, 2단계는 첫 글자까지 보인다", async () => {
    const round = await proverbRound();
    expect(await hint(HOST)).toEqual({ h: null, l: 0 });
    await setHint(round, 1);
    // "고래 싸움에 새우 등 터진다" → 2, 3, 2, 1, 3
    const shape = PROVERB.split(" ").map((w) => w.length);
    expect(shape).toEqual([2, 3, 2, 1, 3]);
    for (const uid of [HOST, B, A, A2]) {
      const h = await hint(uid);
      expect(h.l).toBe(1);
      expect(h.h).toEqual({ level: 1, words: shape.map((len) => ({ len, first: null })) });
    }
    await setHint(round, 2);
    expect((await hint(B)).h).toEqual({
      level: 2,
      words: PROVERB.split(" ").map((w) => ({ len: w.length, first: w[0] })),
    });
  });

  it("힌트에는 제시어 전체가 들어 있지 않다 (정답자·다른 팀·관리자)", async () => {
    const round = await proverbRound();
    await setHint(round, 1);
    await setHint(round, 2);
    const s = (await state(HOST))!;
    const guesser = s.guesser!.id;
    for (const uid of [guesser, B, HOST]) {
      const json = JSON.stringify((await as<{ s: unknown }>(uid, "select rr_state() as s"))[0].s);
      expect(json).not.toContain(PROVERB);
      expect(json).not.toContain("싸움에");
    }
  });

  it("한 단계씩만 올릴 수 있고, 같은 단계를 다시 눌러도 안전하며, 호스트만 쓸 수 있다", async () => {
    const round = await proverbRound();
    await expect(setHint(round, 2)).rejects.toThrow("INVALID_ACTION"); // 1단계를 건너뜀
    await expect(setHint(round, 3)).rejects.toThrow("INVALID_ACTION");
    await setHint(round, 1);
    await setHint(round, 1); // 더블 클릭
    expect((await hint(HOST)).l).toBe(1);
    await expect(as(A, "select host_rr_hint($1, 1)", [round])).rejects.toThrow("NOT_ADMIN");
  });

  it("진행 중인 라운드에서만 쓸 수 있고, 판정 후에는 힌트 대신 제시어가 공개된다", async () => {
    const ready = await prepare();
    await expect(setHint(ready, 1)).rejects.toThrow("INVALID_ACTION");
    await start(ready);
    await setHint(ready, 1);
    await judge(ready, "wrong");
    await expect(setHint(ready, 2)).rejects.toThrow("INVALID_ACTION");
    expect((await hint(B)).h).toBeNull();
  });

  it("점수: 힌트 없음·1단계는 전부, 2단계는 절반(내림)", async () => {
    await as(HOST, "select host_rr_set_settings(10, 10, 3, 25, $1)", [["easy", "easy", "easy"]]);
    const expected = [25, 25, 12];
    for (const [i, points] of expected.entries()) {
      const round = await prepare();
      await start(round);
      if (i >= 1) await setHint(round, 1);
      if (i >= 2) await setHint(round, 2);
      await judge(round, "correct");
      expect(await state(HOST)).toMatchObject({ result: "correct", points });
    }
    expect((await overview()).teams.find((x) => x.team === "A")).toMatchObject({ points: 62 });
  });

  it("2단계 힌트를 써도 오답은 0점", async () => {
    const round = await prepare();
    await start(round);
    await setHint(round, 1);
    await setHint(round, 2);
    await judge(round, "wrong");
    expect(await state(HOST)).toMatchObject({ result: "wrong", points: 0 });
  });
});
