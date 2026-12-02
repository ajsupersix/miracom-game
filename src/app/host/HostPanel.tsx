"use client";

import Link from "next/link";
import { useState } from "react";
import TeamScores from "@/components/TeamScores";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import TugScene from "@/components/TugScene";
import { useEventInfo } from "@/hooks/useEventInfo";
import { useEventState } from "@/hooks/useEventState";
import { useTeamBonus } from "@/hooks/useTeamBonus";
import { useTeamScores } from "@/hooks/useTeamScores";
import { useTug } from "@/hooks/useTug";
import { createClient } from "@/lib/supabase/client";
import type { EventInfo } from "@/lib/event-info";
import type { EventState, Game, WinMetric } from "@/lib/types";
import BonusPanel from "./BonusPanel";
import EventInfoPanel from "./EventInfoPanel";
import RelayPanel from "./RelayPanel";
import Roster from "./Roster";
import ScoringSettings from "./ScoringSettings";
import SoundPanel from "./SoundPanel";
import TeamSettings from "./TeamSettings";
import TugBracketPanel from "./TugBracketPanel";

export type Stage = { id: string; title: string; game_id: string | null };

const ERRORS: Record<string, string> = {
  NOT_ADMIN: "관리자 권한이 없습니다.",
  INVALID_INFO: "입장 상태를 바꾸지 못했습니다. 0011 마이그레이션 실행 여부를 확인해 주세요.",
  STALE_STATE: "이미 처리됐거나 다른 화면에서 상태가 바뀌었습니다. 화면을 확인해 주세요.",
  STAGE_LIVE: "게임 진행 중에는 할 수 없습니다. 먼저 게임을 종료해 주세요.",
  INVALID_NAME: "팀명은 1~10자로 입력해 주세요.",
  DUPLICATE_NAME: "같은 이름의 팀이 있습니다. 팀마다 다른 이름을 써 주세요.",
  INVALID_TEAM: "팀을 확인해 주세요. 네 자리에 서로 다른 팀이 들어가야 합니다.",
  INVALID_POINTS: "점수를 확인해 주세요.",
  BRACKET_REQUIRED: "토너먼트 대진을 먼저 정해 주세요. (랜덤 추첨 또는 직접 정하기)",
  TOURNAMENT_DONE: "모든 경기가 끝났습니다. 처음부터 다시 하려면 토너먼트를 초기화하세요.",
  BRACKET_LOCKED: "경기가 시작된 뒤에는 대진을 바꿀 수 없습니다.",
  TEAM_COUNT: "토너먼트는 팀이 4개일 때만 진행할 수 있습니다.",
  INVALID_CAPACITY: "정원은 1~100명으로 입력해 주세요.",
  NO_STAGE: "더 이동할 스테이지가 없습니다.",
  NO_WINNER: "승리 팀이 없습니다. 게임을 다시 시작하거나 승리 팀을 선택해 주세요.",
  STILL_SUBMITTING: "제출 중인 기록이 있습니다. 15초 뒤에 다시 눌러 주세요.",
  STAGE_NOT_LIVE: "릴레이 그림 퀴즈를 먼저 '게임 시작'해 주세요.",
  ROUND_ACTIVE: "진행 중인 라운드가 있습니다. 판정하거나 건너뛰기를 눌러 주세요.",
  TEAM_FINISHED: "이 팀은 정해진 라운드를 모두 마쳤습니다.",
  NOT_ENOUGH_PLAYERS: "접속 중인 팀원이 2명 이상이어야 합니다. (정답자 1명 + 그리는 사람 1명 이상)",
  NO_WORD: "뽑을 수 있는 단어가 없습니다. 단어를 더 등록해 주세요.",
  INVALID_ACTION: "지금은 할 수 없는 동작입니다. 화면을 확인해 주세요.",
  INVALID_WORDS: "단어를 확인해 주세요. (1~20자, 난이도 선택)",
  WORD_IN_USE: "이미 사용한 단어는 지울 수 없습니다.",
  INVALID_SETTINGS: "설정 값 범위를 확인해 주세요. (시간 3~60초, 라운드 1~10, 점수 0~1000)",
};

const PHASE = { ready: "준비", live: "진행 중", ended: "종료" };

export type Run = (fn: string, args?: Record<string, unknown>) => Promise<boolean>;

export default function HostPanel({
  stages,
  games,
  initial,
  initialInfo,
}: {
  stages: Stage[];
  games: Game[];
  initial: EventState;
  initialInfo: EventInfo;
}) {
  const { state, error, reload } = useEventState(initial);
  const entryOpen = useEventInfo(initialInfo).entry_open;
  const bonus = useTeamBonus();
  const scores = useTeamScores(state.version, bonus.revision);
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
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

  async function toggleEntry() {
    if (
      entryOpen &&
      !window.confirm(
        "입장을 닫으면 아직 들어오지 않은 참가자는 /welcome으로 돌아갑니다.\n이미 게임 화면을 열어 둔 참가자는 새로고침하기 전까지 유지됩니다. 닫을까요?",
      )
    )
      return;
    await run("host_set_entry_open", { p_open: !entryOpen });
  }

  async function resetAll() {
    if (!window.confirm("모든 게임 기록, 결과, 응원 점수를 지우고 처음 스테이지로 돌아갑니다. 계속할까요?")) return;
    if (!window.confirm("정말 초기화할까요? 되돌릴 수 없습니다. 행사 중에는 누르지 마세요.")) return;
    if (await run("host_reset_all")) setMessage("전체 초기화를 마쳤습니다.");
  }

  const button = "min-h-16 rounded-2xl py-4 text-xl font-bold transition active:scale-[0.98] disabled:opacity-30";

  return (
    <main className="host-ui mx-auto max-w-[1760px] px-4 py-6 xl:px-20 xl:py-14">
      <div className="mb-10 flex items-center justify-between">
        <h1 className="text-2xl font-bold">사회자</h1>
        <nav className="flex gap-8 text-lg text-white/70 underline">
          <Link href="/admin">팀 배정</Link>
          <Link href="/dashboard" target="_blank">
            대시보드
          </Link>
        </nav>
      </div>

      {/* 3열: 진행(왼쪽) · 게임(가운데) · 설정(오른쪽). 좁은 화면에서는 한 줄로 쌓인다. */}
      <div className="grid gap-10 xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)_minmax(0,480px)] xl:items-start">
      <div className="space-y-10">
      {/* 리허설 때 헷갈리지 않도록 현재 입장 상태를 크게 보여 준다. */}
      <section
        className={`rounded-3xl p-8 text-center ${
          entryOpen ? "bg-emerald-500/15 ring-4 ring-emerald-400" : "bg-red-500/10 ring-4 ring-red-400"
        }`}
        aria-label="입장 상태"
      >
        <p className="text-sm text-white/70">참가자 입장</p>
        <p className={`text-5xl font-bold ${entryOpen ? "text-emerald-300" : "text-red-300"}`} role="status">
          {entryOpen ? "🟢 오픈" : "🔴 닫힘"}
        </p>
        <p className="mt-2 text-sm text-white/70">
          {entryOpen
            ? "/welcome에 입장 버튼이 보이고 참가자가 게임 페이지로 들어올 수 있습니다."
            : "/welcome에는 대기 안내만 보이고, 호스트·관리자가 아닌 사람은 다른 페이지로 들어올 수 없습니다."}
        </p>
        <button
          role="switch"
          aria-checked={entryOpen}
          disabled={busy}
          onClick={toggleEntry}
          className={`mt-6 min-h-16 w-full rounded-2xl py-4 text-xl font-bold transition active:scale-[0.98] disabled:opacity-30 ${
            entryOpen ? "border border-red-400 text-red-200" : "bg-emerald-500 text-ink"
          }`}
        >
          {entryOpen ? "입장 닫기" : "입장 열기"}
        </button>
      </section>

      <section className="rounded-3xl surface p-8 text-center" aria-live="polite">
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
                i === index ? "border-gold bg-gold text-ink" : "border-white/20 text-white/70"
              }`}
            >
              {s.title}
            </li>
          ))}
        </ol>
        {error && <p className="mt-3 text-sm text-red-300">연결 재시도 중…</p>}
      </section>

      <section className="grid grid-cols-2 gap-4">
        <button
          className={`${button} bg-brand`}
          disabled={busy || state.kind !== "game" || live}
          onClick={startGame}
        >
          {game?.config.engine === "tug" ? "경기 시작" : "게임 시작"}
        </button>
        <button className={`${button} bg-red-600`} disabled={busy || !live} onClick={() => act("end")}>
          {game?.config.engine === "tug" ? "경기 중단" : "게임 종료"}
        </button>
        <button
          className={`${button} col-span-2 bg-gold text-ink`}
          disabled={busy || !ended || state.revealed}
          onClick={() => act("reveal")}
        >
          {game?.config.engine === "tug" ? "결과 공개 (토너먼트 종료 시 자동)" : "결과 공개"}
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

      </div>

      <div className="space-y-10">
      {game?.config.engine === "relay" && (
        <RelayPanel stageVersion={state.version} live={live} ended={ended} busy={busy} run={run} />
      )}

      {game?.config.engine === "tug" && (
        <>
          <TugBracketPanel version={state.version} live={live} busy={busy} run={run} />
          <Tug game={game} state={state} busy={busy} run={run} />
        </>
      )}

      {game?.mode === "team" && !game.config.engine && ended && !state.revealed && (
        <section className="space-y-4 rounded-3xl surface p-8">
          <h2 className="text-xl font-bold">
            승리 팀 직접 선택
            {state.winner_team && <span className="ml-2 text-gold">선택: {teams[state.winner_team].name}</span>}
          </h2>
          <p className="text-sm text-white/70">앱에서 판정하지 못했을 때만 사용합니다. 선택한 뒤 결과 공개를 누르세요.</p>
          <div className="grid grid-cols-2 gap-3">
            {TEAM_IDS.map((team) => (
              <button
                key={team}
                className={`${button} ${teams[team].bg}`}
                disabled={busy}
                onClick={() => run("host_set_winner", { p_team: team, p_version: state.version })}
              >
                {teams[team].name} 승리
              </button>
            ))}
          </div>
        </section>
      )}

      <BonusPanel items={bonus.items} />
      </div>

      <div className="space-y-10">
      <EventInfoPanel initial={initialInfo} />

      <SoundPanel />

      <TeamSettings busy={busy} run={run} />

      <ScoringSettings busy={busy} run={run} />

      <Roster live={live} />

      <section>
        <h2 className="mb-2 text-xl font-bold">팀 누적 점수 (공개한 결과 + 응원 점수)</h2>
        <TeamScores scores={scores} />
      </section>

      <section className="pt-2">
        <button className={`${button} w-full border border-red-500 text-red-300`} disabled={busy} onClick={resetAll}>
          기록 전체 초기화 (리허설용)
        </button>
        <p className="mt-2 text-center text-sm text-white/65">이름과 팀 배정은 유지됩니다.</p>
      </section>
      </div>
      </div>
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
    <section className="space-y-3 rounded-3xl surface p-8">
      {state.phase !== "ready" && (
        <TugScene round={round} step={step} loaded={loaded} winner={state.revealed ? state.winner_team : null} />
      )}
      <h2 className="text-xl font-bold">줄다리기 판정 방식</h2>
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
      <p className="text-xs text-white/65">다음에 시작하는 판부터 적용됩니다. 평균은 게임 화면을 연 팀원 전체로 나눕니다.</p>
    </section>
  );
}
