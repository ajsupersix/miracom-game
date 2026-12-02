"use client";

import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import Banner from "@/components/Banner";
import CountUp from "@/components/CountUp";
import Logo from "@/components/Logo";
import TeamName from "@/components/TeamName";
import TeamSummary from "@/components/TeamSummary";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { useEventState } from "@/hooks/useEventState";
import { useTeamBonus } from "@/hooks/useTeamBonus";
import { useTeamGameScores } from "@/hooks/useTeamGameScores";
import { useTeamScores } from "@/hooks/useTeamScores";
import { signed } from "@/lib/bonus";
import { celebrate } from "@/lib/celebrate";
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
}: {
  games: Game[];
  stages: StageInfo[];
  initial: EventState;
}) {
  const { state, error } = useEventState(initial);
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
          </header>
          <div className="flex min-h-0 flex-1 gap-[3cqh] pt-[1cqh]">
            <section className="flex min-w-0 flex-1 flex-col">
              <Stage state={state} game={games.find((g) => g.id === state.game_id)} scores={scores} summary={summary} />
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
  summary,
}: {
  state: EventState;
  game?: Game;
  scores: TeamScore[] | null;
  /** 팀 종합 표 (게임별 획득 점수) */
  summary: React.ReactNode;
}) {
  const teams = useTeams();
  if (state.kind === "final") {
    return <FinalBoard scores={scores} summary={summary} />;
  }
  if (state.kind === "lobby" || !game) {
    return <Lobby next={state.next_title} summary={summary} />;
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
      <Message label={state.title} title={`${teams[winner].name} 승리!`} titleClass={teams[winner].text} titleSize={headlineSize(teams[winner].name, 11)}>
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

/** 우승·승리 발표 글자 크기(cqh). 팀 이름이 길수록 줄여서 두 줄이 되더라도 화면을 넘지 않게 한다. */
function headlineSize(name: string, base: number) {
  const length = [...name].length;
  const scale = length <= 5 ? 1 : length <= 7 ? 0.82 : 0.66;
  return `${(base * scale).toFixed(2)}cqh`;
}

/** 최종 결과: 우승 팀 발표, 순위 카드 4장, 게임별 점수 표. 배너 없이 점수에 집중한다. */
function FinalBoard({ scores, summary }: { scores: TeamScore[] | null; summary: React.ReactNode }) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  const winner = winnerOf(scores);
  const ranked = rankTeams(scores, ids);
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[1.6cqh]" aria-live="polite">
      <p className="text-[3.4cqh] tracking-[0.4em] text-white/70">최종 결과</p>
      <h1 className="font-bold leading-none wrap-anywhere" style={{ fontSize: headlineSize(winner ? teams[winner].name : "", 9.5) }}>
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
              <div className="mt-[0.6cqh] px-[1cqh]">
                <TeamName name={teams[team].name} size="3.6cqh" className={`text-center ${teams[team].text}`} />
              </div>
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

/** 대기 화면: 현수막, 다음 게임 안내, 그리고 팀 종합. (환영 메시지는 /welcome과 참가자 화면에만 나온다.) */
function Lobby({ next, summary }: { next: string | null; summary: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[2.4cqh] text-center" aria-live="polite">
      <Banner className="w-[62%] rounded-[2cqh]" preload />
      <p className="text-[4.2cqh] text-white/70">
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
  titleSize = "11cqh",
  children,
}: {
  label: string;
  title: string;
  titleClass?: string;
  titleSize?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="m-auto text-center" aria-live="polite">
      <p className="text-[5cqh] text-white/70">{label}</p>
      <p className={`my-[3cqh] font-bold leading-tight wrap-anywhere ${titleClass || "text-white"}`} style={{ fontSize: titleSize }}>
        {title}
      </p>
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
            {/* 배지는 고정 크기, 이름은 남은 칸을 쓴다. (겹치지 않는다) */}
            <div className="flex items-center gap-[0.8cqh] px-[1cqh]">
              <span
                className={`shrink-0 rounded-full px-[1cqh] text-[2.4cqh] font-bold ${
                  scores ? (rank === 1 ? "bg-gold text-ink" : "bg-white/15 text-white/80") : "invisible"
                }`}
              >
                {`${rank}위`}
              </span>
              <TeamName name={teams[team].name} size="3.8cqh" className={`flex-1 text-center ${teams[team].text}`} />
            </div>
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
