import { beforeEach, describe, expect, it } from "vitest";
import { A, B, createDb, GAME } from "./harness";

const HOST = "00000000-0000-0000-0000-0000000000f0";

let t: Awaited<ReturnType<typeof createDb>>;
let as: typeof t.as;

const give = (uid: string, team: string, points: number, reason = "") =>
  as<{ id: string }>(uid, "select host_give_bonus($1, $2, $3) as id", [team, points, reason]);
const totals = async () => (await as<{ points: number }>(A, "select points from get_team_scores() order by team")).map((r) => r.points);

beforeEach(async () => {
  t = await createDb();
  ({ as } = t);
  await t.addUser(HOST, "사회자");
  await t.addUser(A, "에이", "A");
  await t.addUser(B, "비이", "B");
  await t.db.query("insert into admins values ($1)", [HOST]);
});

describe("응원 점수", () => {
  it("관리자만 줄 수 있고 팀 종합에 합산된다", async () => {
    expect(await totals()).toEqual([0, 0, 0, 0]);
    await give(HOST, "A", 10, "응원상");
    await give(HOST, "B", 5, "단합상");
    await give(HOST, "A", -5, "");
    expect(await totals()).toEqual([5, 5, 0, 0]);
    await expect(give(A, "A", 10)).rejects.toThrow(/NOT_ADMIN/);
  });

  it("게임 점수와 따로 기록하고 합쳐서 계산한다", async () => {
    await t.db.query(
      `insert into scores (game_id, user_id, display_name, result_value, rank_value, achieved_at)
       values ($1, $2, '에이', 777, 0, now())`,
      [GAME, A],
    );
    await t.setStage("stopwatch-777", "live");
    const version = (await as<{ version: number }>(HOST, "select version from event_state"))[0].version;
    await as(HOST, "select host_action('end', $1)", [version]);
    await as(HOST, "select host_action('reveal', $1)", [version + 1]);
    expect(await totals()).toEqual([2, 0, 0, 0]); // 게임 점수만 (참가자 2명이므로 1등 2점)

    await give(HOST, "B", 20, "응원상");
    expect(await totals()).toEqual([2, 20, 0, 0]);
    expect(await as(A, "select team, points from get_team_game_scores() order by team")).toEqual([
      { team: "A", points: 2 },
      { team: "B", points: 0 },
      { team: "C", points: 0 },
      { team: "D", points: 0 },
    ]); // 게임별 표에는 응원 점수가 섞이지 않는다.
  });

  it("점수와 사유를 검사한다", async () => {
    for (const points of [0, 101, -101]) await expect(give(HOST, "A", points)).rejects.toThrow(/INVALID_POINTS/);
    await expect(give(HOST, "Z", 5)).rejects.toThrow(/INVALID_TEAM/);
    await expect(give(HOST, "A", 5, "가".repeat(31))).rejects.toThrow(/INVALID_REASON/);
    expect(await totals()).toEqual([0, 0, 0, 0]);
  });

  it("사유의 공백을 정리한다", async () => {
    await give(HOST, "A", 5, "  베스트   드레서 ");
    expect((await as<{ reason: string }>(A, "select reason from team_bonus"))[0].reason).toBe("베스트 드레서");
  });

  it("취소하면 점수에서 빠지고 내역은 남는다", async () => {
    const { id } = (await give(HOST, "A", 10, "응원상"))[0];
    await give(HOST, "A", 5, "단합상");
    await as(HOST, "select host_cancel_bonus($1)", [id]);
    await as(HOST, "select host_cancel_bonus($1)", [id]); // 다시 취소해도 같다.
    expect(await totals()).toEqual([5, 0, 0, 0]);
    expect(await as(A, "select count(*)::int as n, count(cancelled_at)::int as c from team_bonus")).toEqual([{ n: 2, c: 1 }]);
    await expect(as(A, "select host_cancel_bonus($1)", [id])).rejects.toThrow(/NOT_ADMIN/);
    await expect(as(HOST, "select host_cancel_bonus(gen_random_uuid())")).rejects.toThrow(/NO_BONUS/);
  });

  it("참가자는 직접 쓰거나 고칠 수 없다", async () => {
    await expect(as(A, "insert into team_bonus (team, points) values ('A', 50)")).rejects.toThrow(/permission denied/);
    await give(HOST, "A", 5);
    await expect(as(A, "update team_bonus set points = 100")).rejects.toThrow(/permission denied/);
  });

  it("전체 초기화는 응원 점수도 지운다", async () => {
    await give(HOST, "A", 10, "응원상");
    await as(HOST, "select host_reset_all()");
    expect((await t.db.query("select 1 from team_bonus")).rows).toHaveLength(0);
    expect(await totals()).toEqual([0, 0, 0, 0]);
  });
});
