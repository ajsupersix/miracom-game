"use client";

import Banner from "@/components/Banner";
import EventInfoCard from "@/components/EventInfoCard";
import TeamScores from "@/components/TeamScores";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { gameModules } from "@/games/registry";
import RelayPlay from "@/games/relay-draw/RelayPlay";
import TugPlay from "@/games/tug-of-war/TugPlay";
import { useEventInfo } from "@/hooks/useEventInfo";
import { useEventState } from "@/hooks/useEventState";
import { useMyTeam } from "@/hooks/useMyTeam";
import { useTrackPresence } from "@/hooks/usePresence";
import { useTeamScores } from "@/hooks/useTeamScores";
import type { EventInfo } from "@/lib/event-info";
import { MEDALS } from "@/lib/medals";
import { rankTeams, winnerOf } from "@/lib/teams";
import type { EventState, Game, Team } from "@/lib/types";
import IndividualPlay from "./IndividualPlay";
import { Ranking } from "./leaderboard/LeaderboardView";

type Props = {
  initial: EventState;
  initialInfo: EventInfo;
  games: Game[];
  userId: string;
  displayName: string;
  team: Team;
};

/** 참가자 화면. 사회자가 넘기는 스테이지를 따라 자동으로 바뀐다. */
export default function EventScreen({ initial, initialInfo, games, userId, displayName, team: initialTeam }: Props) {
  const { state, error } = useEventState(initial);
  const info = useEventInfo(initialInfo);
  const team = useMyTeam(initialTeam);
  useTrackPresence();

  return (
    <>
      {error && (
        <p role="alert" className="bg-danger-fill/30 px-4 py-2 text-center text-sm">
          연결이 불안정합니다. 자동으로 다시 연결합니다.
        </p>
      )}
      <Screen state={state} info={info} games={games} userId={userId} displayName={displayName} team={team} />
    </>
  );
}

function Screen({
  state,
  info,
  games,
  userId,
  displayName,
  team,
}: Omit<Props, "initial" | "initialInfo"> & { state: EventState; info: EventInfo }) {
  const teams = useTeams();
  const who = (
    <p className="text-white/70">
      {displayName} 님 · <strong className={teams[team].text}>{teams[team].name}</strong>
    </p>
  );

  if (state.kind === "final") {
    // 사회자가 「최종 결과 발표」를 누르기 전에는 결과를 보여 주지 않는다.
    if (!state.revealed) return <Notice title="최종 결과 발표를 기다리는 중" detail="곧 무대에서 발표합니다." />;
    return <Final version={state.version} />;
  }
  if (state.kind === "offline") {
    return (
      <Notice title={`오프라인 게임 진행 중: ${state.title}`}>
        <MyRank version={state.version} team={team} />
        {who}
      </Notice>
    );
  }

  const game = games.find((g) => g.id === state.game_id);
  if (state.kind === "lobby" || !game) {
    return <Lobby info={info} />;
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
    if (game.config.engine === "relay") {
      return (
        <RelayPlay
          key={`${state.stage_id}:${state.reset_no}`}
          userId={userId}
          team={team}
          version={state.version}
          ended={state.phase === "ended"}
        />
      );
    }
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
        <h1 className="mb-4 text-center text-3xl font-bold text-gold">{state.title} 결과</h1>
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

/** 우리 팀의 중간 순위. 점수를 가린 동안에는 순위도 보여 주지 않는다. */
function MyRank({ version, team }: { version: number; team: Team }) {
  const scores = useTeamScores(version);
  const { ids } = useTeamBook();
  if (!scores) return null;
  if (scores.some((s) => s.points === null)) return <p className="text-xl text-white/70">점수는 최종 결과 발표 때 공개됩니다.</p>;
  const mine = rankTeams(scores, ids).find((r) => r.team === team);
  if (!mine) return null;
  return (
    <p className="text-xl">
      우리 팀 <strong className="text-3xl text-gold">{mine.rank}위</strong>
      <span className="ml-2 text-white/70">· {mine.points}점 · 중간 집계</span>
    </p>
  );
}

const PLACE_ICON = ["🥇", "🥈", "🥉"];

/** 최종 결과: 배너 없이 우승 팀과 순위 카드를 보여 준다. */
function Final({ version }: { version: number }) {
  const scores = useTeamScores(version);
  const teams = useTeams();
  const { ids } = useTeamBook();
  const winner = winnerOf(scores);
  const ranked = rankTeams(scores, ids);

  return (
    <main
      className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-xl flex-col items-center justify-center gap-6 px-5 py-10 text-center"
      aria-live="polite"
    >
      <p className="text-lg tracking-widest text-white/70">최종 결과</p>
      <h1 className="text-4xl font-bold leading-tight wrap-anywhere">
        {!scores ? (
          "집계 중…"
        ) : winner ? (
          <>
            <span aria-hidden>🏆 </span>
            <span className={teams[winner].text}>{teams[winner].name}</span> 우승!
          </>
        ) : (
          "무승부!"
        )}
      </h1>
      <ol className="w-full space-y-3">
        {ranked.map(({ team, rank, points }) => (
          <li
            key={team}
            className={`flex items-center gap-3 rounded-2xl border px-4 ${scores && rank === 1 ? "py-5" : "py-3"} ${
              scores && MEDALS[rank - 1] ? MEDALS[rank - 1].className : "surface border-white/15"
            }`}
          >
            <span className="w-9 text-center text-2xl font-bold tabular-nums" aria-label={`${rank}위`}>
              {scores ? (PLACE_ICON[rank - 1] ?? rank) : "–"}
            </span>
            <span aria-hidden className={`h-8 w-1.5 shrink-0 rounded-full ${teams[team].bg}`} />
            <span className={`min-w-0 flex-1 truncate text-left text-xl font-bold ${teams[team].text}`}>
              {teams[team].name}
            </span>
            <span className={`font-bold tabular-nums ${scores && rank === 1 ? "text-4xl text-gold" : "text-3xl"}`}>
              {scores ? points : "–"}
              <span className="ml-0.5 text-base font-normal text-white/70">점</span>
            </span>
          </li>
        ))}
      </ol>
    </main>
  );
}

/** 대기 중: 환영 메시지와 행사 정보를 함께 보여 준다. */
/** 게임 시작 전 대기 화면: 현수막과 행사 안내만 보여 준다. */
function Lobby({ info }: { info: EventInfo }) {
  return (
    <main className="pb-10" aria-live="polite">
      <h1 className="sr-only">행사 안내</h1>
      <Banner preload />
      <div className="mx-auto flex max-w-xl flex-col items-center gap-5 px-5 pt-6 text-center">
        {info.welcome_message && (
          <p className="whitespace-pre-line text-lg leading-relaxed text-white/90 wrap-anywhere">{info.welcome_message}</p>
        )}
        <EventInfoCard info={info} />
      </div>
    </main>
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
