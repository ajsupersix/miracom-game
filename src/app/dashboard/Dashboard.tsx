"use client";

import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import Banner from "@/components/Banner";
import CountUp from "@/components/CountUp";
import Logo from "@/components/Logo";
import TeamSummary from "@/components/TeamSummary";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { useEventInfo } from "@/hooks/useEventInfo";
import { useEventState } from "@/hooks/useEventState";
import { useTeamBonus } from "@/hooks/useTeamBonus";
import { useTeamGameScores } from "@/hooks/useTeamGameScores";
import { useTeamScores } from "@/hooks/useTeamScores";
import { signed } from "@/lib/bonus";
import { celebrate } from "@/lib/celebrate";
import type { EventInfo } from "@/lib/event-info";
import { gameStatus, type StageInfo } from "@/lib/leaderboard";
import { rankTeams, winnerOf } from "@/lib/teams";
import type { EventState, Game, Team, TeamBonus, TeamScore } from "@/lib/types";
import Board from "./Board";
import BonusOverlay from "./BonusOverlay";
import SoundControl from "./SoundControl";
import RelayBoard from "./RelayBoard";
import TugBoard from "./TugBoard";
import { useStageSound } from "./useSounds";

// 크기는 모두 16:9 무대 기준(cqh)이라 프로젝터 해상도와 무관하게 같은 비율로 보인다.
export default function Dashboard({
  games,
  stages,
  initial,
  initialInfo,
}: {
  games: Game[];
  stages: StageInfo[];
  initial: EventState;
  initialInfo: EventInfo;
}) {
  const { state, error } = useEventState(initial);
  const info = useEventInfo(initialInfo);
  // 응원 점수를 주면 화면 위에 크게 보여 주고(queue 순서대로), 점수판 숫자가 올라간다.
  const [queue, setQueue] = useState<TeamBonus[]>([]);
  const enqueue = useCallback((bonus: TeamBonus) => setQueue((prev) => [...prev, bonus]), []);
  const dismiss = useCallback((id: string) => setQueue((prev) => prev.filter((b) => b.id !== id)), []);
  const bonus = useTeamBonus({ onInsert: enqueue });
  const scores = useTeamScores(state.version, bonus.revision);
  const gameScores = useTeamGameScores(state.version);
  const summary = (
    <TeamSummary
      big
      games={games}
      statusOf={(id) => gameStatus(id, stages, state)}
      totals={scores}
      gameScores={gameScores}
      bonus={bonus.items}
    />
  );
  useStageSound(state, games.find((g) => g.id === state.game_id));

  return (
    <main className="flex h-dvh items-center justify-center overflow-hidden">
      <div className="@container-size relative aspect-video w-[min(100vw,177.78dvh)]">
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
              <Stage state={state} game={games.find((g) => g.id === state.game_id)} scores={scores} info={info} summary={summary} />
            </section>
            <ScoreSide scores={scores} current={queue[0]} />
          </div>
        </div>
        <BonusOverlay current={queue[0]} onDone={dismiss} />
      </div>
    </main>
  );
}

function Stage({
  state,
  game,
  scores,
  info,
  summary,
}: {
  state: EventState;
  game?: Game;
  scores: TeamScore[] | null;
  info: EventInfo;
  /** 팀 종합 표 (게임별 획득 점수) */
  summary: React.ReactNode;
}) {
  const teams = useTeams();
  if (state.kind === "final") {
    return <FinalBoard scores={scores} summary={summary} />;
  }
  if (state.kind === "lobby" || !game) {
    return <Lobby info={info} next={state.next_title} summary={summary} />;
  }
  if (state.phase === "ready" && game.config.engine !== "tug") {
    return (
      <Message label="다음 게임" title={state.title}>
        <p className="text-[4cqh] text-white/70">{game.description}</p>
      </Message>
    );
  }

  const winner = state.revealed ? state.winner_team : null;
  if (game.mode === "team") {
    if (game.config.engine === "relay") {
      return <RelayBoard key={`${state.stage_id}:${state.reset_no}`} version={state.version} />;
    }
    if (game.config.engine) {
      return (
        <TugBoard
          key={`${state.stage_id}:${state.reset_no}`}
          gameId={game.id}
          version={state.version}
          winner={winner}
        />
      );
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

const PLACE_ICON = ["🥇", "🥈", "🥉"];

/** 최종 결과: 우승 팀 발표, 순위 카드 4장, 게임별 점수 표. 배너 없이 점수에 집중한다. */
function FinalBoard({ scores, summary }: { scores: TeamScore[] | null; summary: React.ReactNode }) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  const winner = winnerOf(scores);
  const ranked = rankTeams(scores, ids);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[1.6cqh]" aria-live="polite">
      <p className="text-[3.4cqh] tracking-[0.4em] text-white/70">최종 결과</p>
      <h1 className="text-[9.5cqh] font-bold leading-none wrap-anywhere">
        {!scores ? (
          "집계 중…"
        ) : winner ? (
          <>
            <span aria-hidden>🏆 </span>
            <span className={teams[winner].text}>{teams[winner].name}</span> <span className="gold-text">우승!</span>
          </>
        ) : (
          "무승부!"
        )}
      </h1>
      {winner && <Celebrate />}
      <ol className="grid w-full grid-cols-4 items-end gap-[2cqh]">
        {ranked.map(({ team, rank, points }) => {
          const first = !!scores && rank === 1;
          return (
            <li
              key={team}
              className={`rounded-[2.2cqh] border-[0.5cqh] text-center ${
                first ? "surface-hero py-[2.2cqh]" : `surface py-[1.4cqh] ${teams[team].border}`
              }`}
            >
              <p className="text-[4.4cqh] leading-none" aria-label={scores ? `${rank}위` : undefined}>
                {scores ? (PLACE_ICON[rank - 1] ?? `${rank}위`) : "–"}
              </p>
              <p className={`mt-[0.6cqh] truncate px-[1cqh] text-[3.6cqh] font-bold ${teams[team].text}`}>
                {teams[team].name}
              </p>
              <p className={`font-bold leading-tight tabular-nums ${first ? "gold-text text-[9cqh]" : "text-[7cqh]"}`}>
                <CountUp value={scores ? points : undefined} />
              </p>
            </li>
          );
        })}
      </ol>
      <div className="min-h-0 w-full overflow-hidden">{summary}</div>
    </div>
  );
}

/** 대기 화면: 현수막, 환영 메시지, 다음 게임 안내, 그리고 팀 종합 */
function Lobby({ info, next, summary }: { info: EventInfo; next: string | null; summary: React.ReactNode }) {
  const length = info.welcome_message.length;
  const size = length <= 50 ? "text-[5.2cqh]" : length <= 110 ? "text-[4.2cqh]" : "text-[3.4cqh]";
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[2cqh] text-center" aria-live="polite">
      <Banner className="w-[58%] rounded-[2cqh]" preload />
      {info.welcome_message && (
        <p className={`${size} min-h-0 overflow-hidden whitespace-pre-line font-bold leading-snug wrap-anywhere`}>
          <span className="gold-text">{info.welcome_message}</span>
        </p>
      )}
      <p className="text-[3.8cqh] text-white/70">
        {next ? (
          <>
            다음 게임 <strong className="ml-[1cqh] text-gold">{next}</strong>
          </>
        ) : (
          "잠시만 기다려 주세요"
        )}
      </p>
      <div className="min-h-0 w-full overflow-hidden">{summary}</div>
    </div>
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

/** 4팀 순위 카드. 점수가 바뀌어 순위가 달라지면 카드가 자리를 바꾸며 움직인다. */
function ScoreSide({ scores, current }: { scores: TeamScore[] | null; current?: TeamBonus }) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  // 점수를 아직 못 읽었으면 표시 순서 그대로 둔다.
  const ranked = scores ? rankTeams(scores, ids) : ids.map((team, index) => ({ team, points: 0, rank: 1, index }));
  return (
    <aside className="flex w-[24cqh] shrink-0 flex-col justify-center gap-[1.4cqh]" aria-label="팀 누적 점수">
      <h2 className="text-center text-[2.8cqh] text-white/70">누적 점수</h2>
      <LayoutGroup>
        {ranked.map(({ team, rank }) => (
          <motion.div
            key={team}
            layout="position"
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            className={`relative surface rounded-[2.2cqh] border-[0.5cqh] py-[1.2cqh] text-center transition-colors duration-500 ${teams[team].border} ${
              current?.team === team ? "bg-white/20" : ""
            }`}
          >
            <BonusDelta team={team} current={current} />
            <span
              className={`absolute left-[1cqh] top-[0.8cqh] rounded-full px-[1cqh] text-[2.4cqh] font-bold ${
                scores && rank === 1 ? "bg-gold text-ink" : "bg-white/15 text-white/80"
              }`}
            >
              {scores ? `${rank}위` : ""}
            </span>
            <p
              className={`px-[1cqh] pt-[1.6cqh] font-bold leading-tight wrap-anywhere ${teams[team].name.length > 5 ? "text-[3cqh]" : "text-[3.8cqh]"} ${teams[team].text}`}
            >
              {teams[team].name}
            </p>
            <p className="text-[8cqh] font-bold leading-tight tabular-nums">
              <CountUp value={scores?.find((s) => s.team === team)?.points} />
            </p>
          </motion.div>
        ))}
      </LayoutGroup>
    </aside>
  );
}

/** 점수를 받은 팀의 카드 위에 떠오르는 "+10" */
function BonusDelta({ team, current }: { team: Team; current?: TeamBonus }) {
  return (
    <AnimatePresence>
      {current?.team === team && (
        <motion.span
          key={current.id}
          initial={{ opacity: 0, y: 2, scale: 0.5 }}
          animate={{ opacity: 1, y: -2, scale: 1 }}
          exit={{ opacity: 0, y: -8 }}
          className="absolute -top-[2.4cqh] right-[1cqh] rounded-full bg-gold px-[1.4cqh] py-[0.4cqh] text-[3.6cqh] font-bold text-ink"
          aria-hidden
        >
          {signed(current.points)}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
