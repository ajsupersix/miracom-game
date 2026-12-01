"use client";

import TeamScores from "@/components/TeamScores";
import { useTeams } from "@/components/TeamsProvider";
import { gameModules } from "@/games/registry";
import TugPlay from "@/games/tug-of-war/TugPlay";
import { useEventState } from "@/hooks/useEventState";
import { useMyTeam } from "@/hooks/useMyTeam";
import { useTrackPresence } from "@/hooks/usePresence";
import { useTeamScores } from "@/hooks/useTeamScores";
import { winnerOf } from "@/lib/teams";
import type { EventState, Game, Team } from "@/lib/types";
import IndividualPlay from "./IndividualPlay";
import { Ranking } from "./leaderboard/LeaderboardView";

type Props = { initial: EventState; games: Game[]; userId: string; displayName: string; team: Team };

/** 참가자 화면. 사회자가 넘기는 스테이지를 따라 자동으로 바뀐다. */
export default function EventScreen({ initial, games, userId, displayName, team: initialTeam }: Props) {
  const { state, error } = useEventState(initial);
  const team = useMyTeam(initialTeam);
  useTrackPresence(userId);

  return (
    <>
      {error && (
        <p role="alert" className="bg-red-900/60 px-4 py-2 text-center text-sm">
          연결이 불안정합니다. 자동으로 다시 연결합니다.
        </p>
      )}
      <Screen state={state} games={games} userId={userId} displayName={displayName} team={team} />
    </>
  );
}

function Screen({ state, games, userId, displayName, team }: Omit<Props, "initial"> & { state: EventState }) {
  const teams = useTeams();
  const who = (
    <p className="text-white/70">
      {displayName} 님 · <strong className={teams[team].text}>{teams[team].name}</strong>
    </p>
  );

  if (state.kind === "final") return <Final version={state.version} />;

  const game = games.find((g) => g.id === state.game_id);
  if (state.kind === "lobby" || !game) {
    return (
      <Notice title="다음 게임을 기다리는 중" detail={state.next_title ? `다음 게임: ${state.next_title}` : undefined}>
        {who}
      </Notice>
    );
  }
  if (state.phase === "ready") {
    return (
      <Notice title="다음 게임을 기다리는 중" detail={`곧 시작: ${state.title}`}>
        <p className="text-white/70">{game.description}</p>
        {who}
      </Notice>
    );
  }

  if (game.mode === "team") {
    // 앱에서 진행하는 게임은 끝난 뒤에도 같은 화면에서 결과를 보여 준다.
    if (game.config.engine) {
      return (
        <TugPlay
          key={`${state.stage_id}:${state.reset_no}`}
          team={team}
          version={state.version}
          ended={state.phase === "ended"}
          winner={state.revealed ? state.winner_team : null}
        />
      );
    }
    if (state.revealed && state.winner_team) {
      const winner = teams[state.winner_team];
      return (
        <Notice title={`${winner.name} 승리!`} titleClass={winner.text} detail={state.title}>
          <Scores version={state.version} />
        </Notice>
      );
    }
    if (state.phase === "ended") return <Notice title="결과를 기다리는 중" detail={state.title} />;
    return <Notice title={state.title} detail="현장에서 진행합니다." />;
  }

  if (state.revealed) {
    return (
      <main className="mx-auto max-w-xl px-4 py-6">
        <h1 className="mb-4 text-center text-2xl font-bold text-gold">{state.title} 결과</h1>
        <Scores version={state.version} />
        <Ranking game={game} userId={userId} />
      </main>
    );
  }

  const Play = gameModules[game.id]?.Play;
  if (!Play) return <Notice title={state.title} detail="이 화면에서는 참여할 수 없는 게임입니다." />;
  return (
    <IndividualPlay
      key={`${state.stage_id}:${state.reset_no}`}
      Play={Play}
      game={game}
      userId={userId}
      open={state.phase === "live"}
    />
  );
}

function Scores({ version }: { version: number }) {
  return <TeamScores scores={useTeamScores(version)} />;
}

function Final({ version }: { version: number }) {
  const scores = useTeamScores(version);
  const teams = useTeams();
  const winner = winnerOf(scores);

  return (
    <Notice
      title={!scores ? "최종 결과" : winner ? `${teams[winner].name} 우승!` : "무승부!"}
      titleClass={winner ? teams[winner].text : ""}
      detail="최종 결과"
    >
      <TeamScores scores={scores} />
    </Notice>
  );
}

function Notice({
  title,
  detail,
  titleClass = "",
  children,
}: {
  title: string;
  detail?: string;
  titleClass?: string;
  children?: React.ReactNode;
}) {
  return (
    <main
      className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-xl flex-col items-center justify-center gap-5 px-6 py-10 text-center"
      aria-live="polite"
    >
      <h1 className={`text-3xl font-bold wrap-anywhere ${titleClass}`}>{title}</h1>
      {detail && <p className="text-xl text-gold">{detail}</p>}
      {children}
    </main>
  );
}
