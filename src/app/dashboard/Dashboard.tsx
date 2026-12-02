"use client";

import { useEffect } from "react";
import Logo from "@/components/Logo";
import { useTeams } from "@/components/TeamsProvider";
import { useEventState } from "@/hooks/useEventState";
import { useTeamScores } from "@/hooks/useTeamScores";
import { celebrate } from "@/lib/celebrate";
import { TEAM_IDS, winnerOf } from "@/lib/teams";
import type { EventState, Game, TeamScore } from "@/lib/types";
import Board from "./Board";
import SoundControl from "./SoundControl";
import TugBoard from "./TugBoard";
import { useStageSound } from "./useSounds";

// 크기는 모두 16:9 무대 기준(cqh)이라 프로젝터 해상도와 무관하게 같은 비율로 보인다.
export default function Dashboard({ games, initial }: { games: Game[]; initial: EventState }) {
  const { state, error } = useEventState(initial);
  const scores = useTeamScores(state.version);
  useStageSound(state, games.find((g) => g.id === state.game_id));

  return (
    <main className="flex h-dvh items-center justify-center overflow-hidden">
      <div className="@container-size aspect-video w-[min(100vw,177.78dvh)]">
        <div className="flex h-full flex-col px-[4cqh] py-[3cqh]">
          <header className="flex items-center justify-between">
            <Logo className="h-[5cqh] w-auto" />
            <div className="flex items-center gap-[3cqh]">
              <SoundControl />
              {error && (
                <p role="status" className="text-[2.5cqh] text-red-300">
                  연결 재시도 중…
                </p>
              )}
            </div>
            <h1 className="text-[5.5cqh] font-bold tracking-tight">
              미라콤아이앤씨 People팀 <span className="gold-text">2026 송년회</span>
            </h1>
          </header>
          <div className="flex min-h-0 flex-1 gap-[3cqh] pt-[1cqh]">
            <section className="flex min-w-0 flex-1 flex-col">
              <Stage state={state} game={games.find((g) => g.id === state.game_id)} scores={scores} />
            </section>
            <ScoreSide scores={scores} />
          </div>
        </div>
      </div>
    </main>
  );
}

function Stage({ state, game, scores }: { state: EventState; game?: Game; scores: TeamScore[] | null }) {
  const teams = useTeams();
  if (state.kind === "final") {
    const winner = winnerOf(scores);
    return (
      <Message
        label="최종 결과"
        title={!scores ? "집계 중" : winner ? `${teams[winner].name} 우승!` : "무승부!"}
        titleClass={winner ? teams[winner].text : ""}
      >
        {winner && <Celebrate />}
      </Message>
    );
  }
  if (state.kind === "lobby" || !game) {
    return <Message label="다음 게임" title={state.next_title ?? "잠시만 기다려 주세요"} />;
  }
  if (state.phase === "ready") {
    return (
      <Message label="다음 게임" title={state.title}>
        <p className="text-[4cqh] text-white/70">{game.description}</p>
      </Message>
    );
  }

  const winner = state.revealed ? state.winner_team : null;
  if (game.mode === "team") {
    if (game.config.engine) {
      return <TugBoard key={`${state.stage_id}:${state.reset_no}`} version={state.version} winner={winner} />;
    }
    return winner ? (
      <Message label={state.title} title={`${teams[winner].name} 승리!`} titleClass={teams[winner].text}>
        <Celebrate />
      </Message>
    ) : (
      <Message label={state.title} title={state.phase === "live" ? "진행 중" : "결과 집계 중"} />
    );
  }

  if (state.phase === "live") return <Board key={game.id} game={game} heading={`${state.title} 순위`} hitSound />;
  if (!state.revealed) return <Message label={state.title} title="집계 중…" />;
  return (
    <>
      <Celebrate />
      <Board key={game.id} game={game} heading={`${state.title} 결과 발표`} />
    </>
  );
}

/** 화면에 나타날 때 색종이를 한 번 뿌린다. */
export function Celebrate() {
  useEffect(() => celebrate(), []);
  return null;
}

function Message({
  label,
  title,
  titleClass = "gold-text",
  children,
}: {
  label: string;
  title: string;
  titleClass?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="m-auto text-center" aria-live="polite">
      <p className="text-[5cqh] text-white/70">{label}</p>
      <p className={`my-[3cqh] text-[11cqh] font-bold leading-tight wrap-anywhere ${titleClass || "text-white"}`}>{title}</p>
      {children}
    </div>
  );
}

function ScoreSide({ scores }: { scores: TeamScore[] | null }) {
  const teams = useTeams();
  return (
    <aside className="flex w-[24cqh] shrink-0 flex-col justify-center gap-[2cqh]" aria-label="팀 누적 점수">
      <h2 className="text-center text-[3cqh] text-white/70">누적 점수</h2>
      {TEAM_IDS.map((team) => (
        <div
          key={team}
          className={`rounded-[2.5cqh] border-[0.5cqh] bg-white/5 py-[2cqh] text-center ${teams[team].border}`}
        >
          <p
            className={`px-[1cqh] font-bold leading-tight wrap-anywhere ${teams[team].name.length > 5 ? "text-[3.4cqh]" : "text-[4.5cqh]"} ${teams[team].text}`}
          >
            {teams[team].name}
          </p>
          <p className="text-[10cqh] font-bold leading-tight tabular-nums">
            {scores?.find((s) => s.team === team)?.points ?? "–"}
          </p>
        </div>
      ))}
    </aside>
  );
}
