"use client";

import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import TugScene from "@/components/TugScene";
import { useEventInfo } from "@/hooks/useEventInfo";
import { useEventState } from "@/hooks/useEventState";
import { useOnlineUsers } from "@/hooks/usePresence";
import { useTeamBonus } from "@/hooks/useTeamBonus";
import { useTug } from "@/hooks/useTug";
import type { EventInfo } from "@/lib/event-info";
import { offlineGameId } from "@/lib/offline";
import type { EventState, Game } from "@/lib/types";
import BonusPanel from "./BonusPanel";
import OfflineScorePanel from "./OfflineScorePanel";
import OnlineSummary from "./OnlineSummary";
import RelayPanel from "./RelayPanel";
import { useHostRun } from "./run";
import SoundPanel from "./SoundPanel";
import TugBracketPanel from "./TugBracketPanel";

export type Stage = { id: string; title: string; game_id: string | null };

/**
 * 진행 화면: 행사 중에 띄워 두는 단순한 화면.
 * 스테이지 제어와 입장 토글, 현재 스테이지 게임의 진행 버튼, 응원 점수 빠른 버튼, 사운드, 접속 현황만 둔다.
 */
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
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const { run, busy, message, failed } = useHostRun(reload);
  // 접속 현황 채널은 한 화면에서 한 번만 연다. (두 번 열면 먼저 연 쪽이 멈춘다.)
  const presence = useOnlineUsers();

  const index = stages.findIndex((s) => s.id === state.stage_id);
  const game = games.find((g) => g.id === state.game_id);
  const live = state.phase === "live";
  const ended = state.phase === "ended";
  const final = state.kind === "final";
  const offlineId = offlineGameId(state);
  const hidden = state.scores_hidden ?? false;

  const act = (action: string) => run("host_action", { p_action: action, p_version: state.version });

  function startGame() {
    // 줄다리기는 준비된 경기만 시작하므로 지난 경기 결과가 취소되지 않는다.
    if (
      ended &&
      game?.config.engine !== "tug" &&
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

  function reveal() {
    if (
      final &&
      !window.confirm("최종 결과를 발표합니다.\n대시보드와 참가자 화면에 우승 팀과 최종 점수가 공개되고, 점수 가리기도 꺼집니다. 발표할까요?")
    )
      return;
    void act("reveal");
  }

  const button = "min-h-16 rounded-2xl py-4 text-xl font-bold transition active:scale-96 disabled:opacity-30";

  return (
    <main className="host-ui mx-auto max-w-[1760px] px-4 py-6 xl:px-20 xl:py-8">
      {/* 이 탭은 입장 상태와 스테이지 제어가 제목 역할을 한다. 화면을 아끼려고 제목은 스크린 리더용으로만 둔다. */}
      <h1 className="sr-only">진행</h1>
      {/* 3열: 스테이지 제어(왼쪽) · 현재 게임 진행(가운데) · 응원 점수와 사운드(오른쪽). 좁은 화면에서는 한 줄로 쌓인다. */}
      <div className="grid gap-8 xl:grid-cols-3 xl:items-start">
        <div className="space-y-6">
          {/* 리허설 때 헷갈리지 않도록 현재 입장 상태를 크게 보여 준다. */}
          <section
            className={`flex items-center justify-between gap-4 rounded-3xl p-5 ${
              entryOpen ? "bg-success-fill/15 ring-4 ring-success-line" : "bg-danger-fill/10 ring-4 ring-danger-line"
            }`}
            aria-label="입장 상태"
          >
            <div>
              <p className="text-lg text-white/70">참가자 입장</p>
              <p className={`text-3xl font-bold ${entryOpen ? "text-success" : "text-danger"}`} role="status">
                {entryOpen ? "오픈" : "닫힘"}
              </p>
            </div>
            <button
              role="switch"
              aria-checked={entryOpen}
              disabled={busy}
              onClick={toggleEntry}
              className={`min-h-16 rounded-2xl px-6 text-xl font-bold transition active:scale-96 disabled:opacity-30 ${
                entryOpen ? "border border-danger-line text-danger" : "bg-success-fill text-ink"
              }`}
            >
              {entryOpen ? "입장 닫기" : "입장 열기"}
            </button>
          </section>

          {/* 최종 발표 전 긴장감을 위해 대시보드·참가자 화면·리더보드에서 점수 숫자를 가린다. 최종 결과 발표 때 자동으로 꺼진다. */}
          <section className="flex items-center justify-between gap-4 rounded-3xl surface p-5" aria-label="점수 가리기">
            <div>
              <p className="text-lg text-white/70">점수 가리기</p>
              <p className={`text-2xl font-bold ${hidden ? "text-gold" : "text-white/80"}`} role="status">
                {hidden ? "숫자 숨김 · 순위만 표시" : "점수 공개 중"}
              </p>
            </div>
            <button
              role="switch"
              aria-checked={hidden}
              disabled={busy}
              onClick={() => run("host_set_scores_hidden", { p_hidden: !hidden })}
              className={`min-h-16 rounded-2xl px-6 text-xl font-bold transition active:scale-96 disabled:opacity-30 ${
                hidden ? "border border-white/30 text-white" : "bg-white/10 text-white"
              }`}
            >
              {hidden ? "점수 보이기" : "점수 가리기"}
            </button>
          </section>

          <section className="grid grid-cols-2 gap-4" aria-label="스테이지 제어">
            <button className={`${button} bg-brand`} disabled={busy || state.kind !== "game" || live} onClick={startGame}>
              {game?.config.engine === "tug" ? "경기 시작" : "게임 시작"}
            </button>
            <button className={`${button} bg-danger-fill`} disabled={busy || !live} onClick={() => act("end")}>
              {game?.config.engine === "tug" ? "경기 중단" : "게임 종료"}
            </button>
            <button
              className={`${button} col-span-2 bg-gold text-ink`}
              disabled={busy || state.revealed || (!final && !ended)}
              onClick={reveal}
            >
              {final ? "최종 결과 발표" : game?.config.engine === "tug" ? "결과 공개 (토너먼트 종료 시 자동)" : "결과 공개"}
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

          <ol className="flex flex-wrap justify-center gap-2 text-lg" aria-label="스테이지 순서">
            {stages.map((s, i) => (
              <li
                key={s.id}
                aria-current={i === index ? "step" : undefined}
                className={`rounded-full border px-4 py-1 ${
                  i === index ? "border-gold bg-gold text-ink" : "border-white/20 text-white/70"
                }`}
              >
                {s.title}
              </li>
            ))}
          </ol>
          {error && <p className="text-center text-danger">연결 재시도 중…</p>}
          {message && (
            <p role="status" className="text-center text-gold">
              {message}
            </p>
          )}

          <OnlineSummary presence={presence} />
        </div>

        {/* 현재 스테이지 게임의 진행 버튼만 보인다. */}
        <div className="space-y-6">
          {offlineId && (
            <OfflineScorePanel key={offlineId} gameId={offlineId} title={state.title} version={state.version} busy={busy} run={run} />
          )}

          {game?.config.engine === "relay" && (
            <RelayPanel stageVersion={state.version} live={live} ended={ended} busy={busy} run={run} failed={failed} online={presence.online} />
          )}

          {game?.config.engine === "tug" && (
            <>
              <TugBracketPanel version={state.version} live={live} busy={busy} run={run} />
              <TugLive state={state} />
            </>
          )}

          {game?.mode === "team" && !game.config.engine && ended && !state.revealed && (
            <section className="space-y-4 rounded-3xl surface p-8">
              <h2 className="text-2xl font-bold">
                승리 팀 직접 선택
                {state.winner_team && <span className="ml-2 text-gold">선택: {teams[state.winner_team].name}</span>}
              </h2>
              <p className="text-lg text-white/70">앱에서 판정하지 못했을 때만 사용합니다. 선택한 뒤 결과 공개를 누르세요.</p>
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

          {state.kind === "game" && game?.mode === "individual" && (
            <p className="py-8 text-center text-xl text-white/70">
              기록은 참가자 화면에서 자동으로 쌓입니다. 게임 시작·종료·결과 공개만 누르면 됩니다.
            </p>
          )}
        </div>

        <div className="space-y-6">
          <BonusPanel items={bonus.items} compact />
          <SoundPanel />
        </div>
      </div>
    </main>
  );
}

/** 줄다리기 실시간 장면(진행 화면 미리보기) */
function TugLive({ state }: { state: EventState }) {
  const { round, step, loaded } = useTug({ version: state.version, watch: true });
  if (state.phase === "ready") return null;
  return (
    <section aria-label="줄다리기 미리보기">
      <TugScene round={round} step={step} loaded={loaded} winner={state.revealed ? state.winner_team : null} />
    </section>
  );
}
