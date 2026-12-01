"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import TeamScores from "@/components/TeamScores";
import TugScene from "@/components/TugScene";
import { useEventState } from "@/hooks/useEventState";
import { useOnlineUsers } from "@/hooks/usePresence";
import { useTeamScores } from "@/hooks/useTeamScores";
import { useTug } from "@/hooks/useTug";
import { createClient } from "@/lib/supabase/client";
import { TEAMS } from "@/lib/teams";
import type { EventState, Game, Team, WinMetric } from "@/lib/types";

export type Stage = { id: string; title: string; game_id: string | null };

const ERRORS: Record<string, string> = {
  NOT_ADMIN: "관리자 권한이 없습니다.",
  STALE_STATE: "이미 처리됐거나 다른 화면에서 상태가 바뀌었습니다. 화면을 확인해 주세요.",
  STAGE_LIVE: "진행 중에는 스테이지를 옮길 수 없습니다. 먼저 게임을 종료해 주세요.",
  NO_STAGE: "더 이동할 스테이지가 없습니다.",
  NO_WINNER: "승리 팀이 없습니다. 게임을 다시 시작하거나 승리 팀을 선택해 주세요.",
  STILL_SUBMITTING: "제출 중인 기록이 있습니다. 15초 뒤에 다시 눌러 주세요.",
};

const PHASE = { ready: "준비", live: "진행 중", ended: "종료" };

type Run = (fn: string, args?: Record<string, unknown>) => Promise<boolean>;

export default function HostPanel({ stages, games, initial }: { stages: Stage[]; games: Game[]; initial: EventState }) {
  const { state, error, reload } = useEventState(initial);
  const scores = useTeamScores(state.version);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const index = stages.findIndex((s) => s.id === state.stage_id);
  const game = games.find((g) => g.id === state.game_id);
  const live = state.phase === "live";
  const ended = state.phase === "ended";

  const run: Run = async (fn, args) => {
    setBusy(true);
    setMessage("");
    const { error } = await createClient().rpc(fn, args);
    if (error) {
      const code = Object.keys(ERRORS).find((c) => error.message.includes(c));
      setMessage(code ? ERRORS[code] : "처리하지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.");
    }
    await reload();
    setBusy(false);
    return !error;
  };
  const act = (action: string) => run("host_action", { p_action: action, p_version: state.version });

  function startGame() {
    if (
      ended &&
      !window.confirm("종료한 게임을 다시 시작합니다.\n이 스테이지의 결과 공개와 팀 점수가 취소됩니다. 계속할까요?")
    )
      return;
    void act("start");
  }

  async function resetAll() {
    if (!window.confirm("모든 게임 기록과 결과를 지우고 처음 스테이지로 돌아갑니다. 계속할까요?")) return;
    if (!window.confirm("정말 초기화할까요? 되돌릴 수 없습니다. 행사 중에는 누르지 마세요.")) return;
    if (await run("host_reset_all")) setMessage("전체 초기화를 마쳤습니다.");
  }

  const button = "rounded-2xl py-4 text-lg font-bold transition active:scale-[0.98] disabled:opacity-30";

  return (
    <main className="mx-auto max-w-xl space-y-6 px-4 py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">사회자</h1>
        <nav className="flex gap-4 text-sm text-white/60 underline">
          <Link href="/admin">팀 배정</Link>
          <Link href="/dashboard" target="_blank">
            대시보드
          </Link>
        </nav>
      </div>

      <section className="rounded-3xl border border-gold/40 bg-white/5 p-5 text-center" aria-live="polite">
        <p className="text-3xl font-bold">{state.title}</p>
        {state.kind === "game" && (
          <p className="mt-2 text-lg text-gold">
            {PHASE[state.phase]}
            {state.revealed && " · 결과 공개됨"}
          </p>
        )}
        <ol className="mt-4 flex flex-wrap justify-center gap-2 text-sm">
          {stages.map((s, i) => (
            <li
              key={s.id}
              aria-current={i === index ? "step" : undefined}
              className={`rounded-full border px-3 py-1 ${
                i === index ? "border-gold bg-gold text-ink" : "border-white/20 text-white/60"
              }`}
            >
              {s.title}
            </li>
          ))}
        </ol>
        {error && <p className="mt-3 text-sm text-red-300">연결 재시도 중…</p>}
      </section>

      <section className="grid grid-cols-2 gap-3">
        <button
          className={`${button} bg-brand`}
          disabled={busy || state.kind !== "game" || live}
          onClick={startGame}
        >
          게임 시작
        </button>
        <button className={`${button} bg-red-600`} disabled={busy || !live} onClick={() => act("end")}>
          게임 종료
        </button>
        <button
          className={`${button} col-span-2 bg-gold text-ink`}
          disabled={busy || !ended || state.revealed}
          onClick={() => act("reveal")}
        >
          결과 공개
        </button>
        <button className={`${button} bg-white/10`} disabled={busy || live || index <= 0} onClick={() => act("prev")}>
          ◀ 이전 스테이지
        </button>
        <button
          className={`${button} bg-white/10`}
          disabled={busy || live || index >= stages.length - 1}
          onClick={() => act("next")}
        >
          다음 스테이지 ▶
        </button>
      </section>

      {message && (
        <p role="status" className="text-center text-gold">
          {message}
        </p>
      )}

      {game?.config.engine && <Tug game={game} state={state} busy={busy} run={run} />}

      {game?.mode === "team" && ended && !state.revealed && (
        <section className="space-y-3 rounded-2xl border border-white/15 p-4">
          <h2 className="font-bold">
            승리 팀 직접 선택
            {state.winner_team && <span className="ml-2 text-gold">선택: {TEAMS[state.winner_team].name}</span>}
          </h2>
          <p className="text-sm text-white/60">앱에서 판정하지 못했을 때만 사용합니다. 선택한 뒤 결과 공개를 누르세요.</p>
          <div className="grid grid-cols-2 gap-3">
            {(["A", "B"] as const).map((team) => (
              <button
                key={team}
                className={`${button} ${TEAMS[team].bg}`}
                disabled={busy}
                onClick={() => run("host_set_winner", { p_team: team, p_version: state.version })}
              >
                {TEAMS[team].name} 승리
              </button>
            ))}
          </div>
        </section>
      )}

      <Presence />

      <section>
        <h2 className="mb-2 font-bold">팀 누적 점수 (공개한 결과)</h2>
        <TeamScores scores={scores} />
      </section>

      <section className="border-t border-white/10 pt-6">
        <button className={`${button} w-full border border-red-500 text-red-300`} disabled={busy} onClick={resetAll}>
          기록 전체 초기화 (리허설용)
        </button>
        <p className="mt-2 text-center text-xs text-white/50">이름과 팀 배정은 유지됩니다.</p>
      </section>
    </main>
  );
}

/** 줄다리기 판정 방식과 실시간 합계 */
function Tug({ game, state, busy, run }: { game: Game; state: EventState; busy: boolean; run: Run }) {
  const { round, step, loaded } = useTug({ version: state.version, watch: true });
  const [metric, setMetric] = useState<WinMetric>(game.config.win_metric ?? "average");

  async function choose(next: WinMetric) {
    if (await run("host_set_tug_metric", { p_metric: next })) setMetric(next);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-white/15 p-4">
      {state.phase !== "ready" && (
        <TugScene round={round} step={step} loaded={loaded} winner={state.revealed ? state.winner_team : null} />
      )}
      <h2 className="font-bold">줄다리기 판정 방식</h2>
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            ["average", "1인당 평균"],
            ["total", "팀 합계"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            aria-pressed={metric === value}
            disabled={busy || state.phase === "live"}
            onClick={() => choose(value)}
            className={`rounded-xl border py-3 font-bold disabled:opacity-60 ${
              metric === value ? "border-gold bg-gold text-ink" : "border-white/20"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-xs text-white/50">다음에 시작하는 판부터 적용됩니다. 평균은 게임 화면을 연 팀원 전체로 나눕니다.</p>
    </section>
  );
}

/** 접속 중인 사람 수. 팀은 서버의 배정 정보로 센다. */
function Presence() {
  const online = useOnlineUsers();
  const [roster, setRoster] = useState<Map<string, Team | null>>(new Map());

  useEffect(() => {
    const load = async () => {
      const { data } = await createClient().rpc("admin_users");
      if (data) {
        setRoster(new Map((data as { user_id: string; team: Team | null }[]).map((u) => [u.user_id, u.team])));
      }
    };
    void load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, []);

  const count = (team: Team | null) => online.filter((id) => (roster.get(id) ?? null) === team).length;
  const total = (team: Team) => [...roster.values()].filter((t) => t === team).length;

  return (
    <section>
      <h2 className="mb-2 font-bold">
        접속 중 <span className="text-gold">{online.length}명</span>
      </h2>
      <p className="flex gap-4 tabular-nums">
        {(["A", "B"] as const).map((team) => (
          <span key={team} className={TEAMS[team].text}>
            {TEAMS[team].name} {count(team)} / {total(team)}명
          </span>
        ))}
        <span className="text-white/60">미배정 {count(null)}명</span>
      </p>
      <p className="mt-1 text-xs text-white/50">참가자 화면이나 리더보드를 열어 둔 사람입니다.</p>
    </section>
  );
}
