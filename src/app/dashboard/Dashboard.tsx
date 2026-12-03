"use client";

import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import Banner from "@/components/Banner";
import CountUp from "@/components/CountUp";
import Logo from "@/components/Logo";
import StageFrame from "@/components/StageFrame";
import TeamName from "@/components/TeamName";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { useEventState } from "@/hooks/useEventState";
import { useTeamBonus } from "@/hooks/useTeamBonus";
import { useTeamScores } from "@/hooks/useTeamScores";
import { signed } from "@/lib/bonus";
import { HIDDEN, maskScores } from "@/lib/offline";
import { celebrate } from "@/lib/celebrate";
import { rankTeams, winnerOf } from "@/lib/teams";
import type { EventState, Game, Team, TeamBonus, TeamScore } from "@/lib/types";
import Board from "./Board";
import BonusOverlay from "./BonusOverlay";
import OfflineBoard from "./OfflineBoard";
import SoundControl from "./SoundControl";
import RelayBoard from "./RelayBoard";
import TugBoard from "./TugBoard";
import { useStageSound } from "./useSounds";

/**
 * 프로젝터 화면. 1920×1080 무대(StageFrame) 기준으로 만들고, 다른 크기에서는 비율을 유지한 채 줄이거나 키운다.
 * 바깥 여백 좌우 80px·위아래 56px, 구역 사이 40px, 글자는 24px 미만을 쓰지 않는다.
 * 게임 화면이 가운데 넓은 구역을 쓰고, 팀 점수판은 오른쪽에 작게 고정한다.
 */
export default function Dashboard({
  games,
  initial,
}: {
  games: Game[];
  initial: EventState;
}) {
  const { state, error } = useEventState(initial);
  // 응원 점수를 주면 화면 위에 크게 보여 주고(queue 순서대로), 점수판 숫자가 올라간다.
  const [queue, setQueue] = useState<TeamBonus[]>([]);
  const enqueue = useCallback((bonus: TeamBonus) => setQueue((prev) => [...prev, bonus]), []);
  const dismiss = useCallback((id: string) => setQueue((prev) => prev.filter((b) => b.id !== id)), []);
  const bonus = useTeamBonus({ onInsert: enqueue });
  const scores = maskScores(useTeamScores(state.version, bonus.revision), state.scores_hidden);
  const game = games.find((g) => g.id === state.game_id);
  useStageSound(state, game);
  // 아무 게임도 진행하지 않는 대기 화면에서는 누적 점수판을 숨기고 현수막만 보여 준다.
  // 오프라인 게임 화면은 본 화면이 점수판이라 오른쪽 점수판을 두지 않는다. (game이 없어 idle에 포함된다)
  const idle = state.kind === "lobby" || !game;

  return (
    <DashboardShell
      error={error}
      final={state.kind === "final"}
      hideScores={idle && state.kind !== "final"}
      scores={scores}
      current={queue[0]}
      onBonusDone={dismiss}
    >
      <Stage state={state} game={game} scores={scores} />
    </DashboardShell>
  );
}

/** 무대 틀: 위에 로고와 소리 버튼, 아래는 게임 구역(넓게)과 팀 점수판(오른쪽 320px). */
export function DashboardShell({
  error,
  final,
  hideScores = false,
  scores,
  current,
  onBonusDone,
  children,
}: {
  error: boolean;
  final: boolean;
  hideScores?: boolean;
  scores: TeamScore[] | null;
  current?: TeamBonus;
  onBonusDone: (id: string) => void;
  children: React.ReactNode;
}) {
  return (
    <StageFrame>
      <div className="flex h-full flex-col px-20 py-14">
        <header className="flex h-12 shrink-0 items-center justify-between">
          <Logo className="h-10 w-auto" />
          <div className="flex items-center gap-8">
            {error && (
              <p role="status" className="text-2xl text-danger">
                연결 재시도 중…
              </p>
            )}
            <SoundControl />
          </div>
        </header>
        <div className="mt-10 flex min-h-0 flex-1 gap-10">
          <section className="flex min-w-0 flex-1 flex-col">{children}</section>
          {/* 최종 결과에서는 점수판이 본 화면이다. 대기 화면에서는 점수판을 숨긴다. */}
          {!final && !hideScores && <ScoreSide scores={scores} current={current} />}
        </div>
      </div>
      <BonusOverlay current={current} onDone={onBonusDone} />
    </StageFrame>
  );
}

export function Stage({ state, game, scores }: { state: EventState; game?: Game; scores: TeamScore[] | null }) {
  const teams = useTeams();
  if (state.kind === "final") {
    // 사회자가 「최종 결과 발표」를 누르기 전에는 결과를 보여 주지 않는다.
    return state.revealed ? <FinalBoard scores={scores} /> : <Message label="최종 결과" title="곧 발표합니다" />;
  }
  if (state.kind === "offline") return <OfflineBoard key={state.stage_id} title={state.title} scores={scores} />;
  if (state.kind === "lobby" || !game) return <Lobby />;
  if (state.phase === "ready" && game.config.engine !== "tug") {
    return (
      <Message label="다음 게임" title={state.title}>
        <p className="mt-6 text-[40px] text-white/70">{game.description}</p>
      </Message>
    );
  }

  const winner = state.revealed ? state.winner_team : null;
  if (game.mode === "team") {
    if (game.config.engine === "relay") {
      return <RelayBoard key={`${state.stage_id}:${state.reset_no}`} version={state.version} />;
    }
    if (game.config.engine) {
      return <TugBoard key={`${state.stage_id}:${state.reset_no}`} gameId={game.id} version={state.version} winner={winner} />;
    }
    return winner ? (
      <Message label={state.title} title={`${teams[winner].name} 승리!`} titleClass={teams[winner].text} titleSize={headlineSize(teams[winner].name, 96)}>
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

/** 우승·승리 발표 글자 크기(px). 팀 이름이 길수록 줄여서 한 줄에 들어가게 한다. */
export function headlineSize(name: string, base: number) {
  const length = [...name].length;
  const scale = length <= 5 ? 1 : length <= 7 ? 0.83 : 0.67;
  return Math.round(base * scale);
}

/** 최종 결과: 우승 팀 발표와 4팀 순위. 박스 없이 글자 크기와 여백으로 구분한다. 게임별 점수 표는 리더보드에서 본다. */
export function FinalBoard({ scores }: { scores: TeamScore[] | null }) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  const winner = winnerOf(scores);
  const ranked = rankTeams(scores, ids);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-16 text-center" aria-live="polite">
      <div>
        <p className="text-[32px] tracking-[0.4em] text-white/70">최종 결과</p>
        <h1
          className="mt-6 font-bold leading-tight wrap-anywhere"
          style={{ fontSize: winner ? headlineSize(teams[winner].name, 96) : 96 }}
        >
          {!scores ? (
            "집계 중…"
          ) : winner ? (
            <>
              <span aria-hidden>🏆 </span>
              <span className={teams[winner].text}>{teams[winner].name}</span> <span className="gold-text gold-shimmer">우승!</span>
            </>
          ) : (
            "무승부!"
          )}
        </h1>
      </div>
      {winner && <Celebrate />}
      <ol className="grid w-full grid-cols-4 gap-10">
        {ranked.map(({ team, rank, points }) => {
          const first = !!scores && rank === 1;
          return (
            <li key={team} className={`border-t-4 pt-8 ${first ? "border-gold" : "border-white/20"}`}>
              <p className="text-[56px] leading-none" aria-label={scores ? `${rank}위` : undefined}>
                {scores ? (PLACE_ICON[rank - 1] ?? `${rank}위`) : "–"}
              </p>
              <div className="mt-6 px-2">
                <TeamName name={teams[team].name} size="36px" className={`text-center ${teams[team].text}`} />
              </div>
              <p className={`mt-6 font-bold leading-none tabular-nums ${first ? "gold-text text-[144px]" : "text-[120px]"}`}>
                <CountUp value={scores ? points : undefined} />
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** 대기 화면: 현수막만 크게 보여 준다. (누적 점수판과 다음 게임 안내는 표시하지 않는다.) */
export function Lobby() {
  return (
    <div className="flex h-full items-center justify-center">
      <Banner className="w-full max-w-[1600px] rounded-3xl" preload />
    </div>
  );
}

/** 화면에 나타날 때 색종이를 한 번 뿌린다. */
export function Celebrate() {
  useEffect(() => celebrate(), []);
  return null;
}

export function Message({
  label,
  title,
  titleClass = "gold-text",
  titleSize = 64,
  children,
}: {
  label: string;
  title: string;
  titleClass?: string;
  titleSize?: number;
  children?: React.ReactNode;
}) {
  return (
    <div className="m-auto text-center" aria-live="polite">
      <p className="text-[32px] text-white/70">{label}</p>
      <p className={`my-8 font-bold leading-tight wrap-anywhere ${titleClass || "text-white"}`} style={{ fontSize: titleSize }}>
        {title}
      </p>
      {children}
    </div>
  );
}

/**
 * 팀 점수판. 점수가 바뀌어 순위가 달라지면 자리를 바꾸며 움직인다.
 * 테두리 상자 대신 팀 색 세로선으로 구분하고, 순위와 이름은 한 줄에 나란히 둔다. (겹치지 않는다)
 */
function ScoreSide({ scores, current }: { scores: TeamScore[] | null; current?: TeamBonus }) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  // 점수를 아직 못 읽었으면 표시 순서 그대로 둔다.
  const ranked = scores ? rankTeams(scores, ids) : ids.map((team, index) => ({ team, points: 0, rank: 1, index }));
  return (
    <aside className="flex w-[320px] shrink-0 flex-col justify-center gap-8" aria-label="팀 누적 점수">
      <h2 className="text-2xl text-white/70">누적 점수</h2>
      <LayoutGroup>
        {ranked.map(({ team, rank }) => (
          <motion.div
            key={team}
            layout="position"
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            className={`relative rounded-r-2xl border-l-[6px] py-2 pl-6 pr-2 transition-colors duration-500 ${teams[team].border} ${
              current?.team === team ? "bg-white/10" : ""
            }`}
          >
            <BonusDelta team={team} current={current} />
            <div className="flex items-center gap-4">
              <span
                className={`shrink-0 text-2xl font-bold ${scores ? (rank === 1 ? "text-gold" : "text-white/70") : "invisible"}`}
              >
                {rank}위
              </span>
              <TeamName name={teams[team].name} size="32px" className={`flex-1 ${teams[team].text}`} />
            </div>
            <p className="mt-2 text-[72px] font-bold leading-none tabular-nums">
              {scores?.some((s) => s.points === null) ? HIDDEN : <CountUp value={scores?.find((s) => s.team === team)?.points} />}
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
          className="absolute -top-6 right-2 rounded-full bg-gold px-4 py-1 text-4xl font-bold text-ink"
          aria-hidden
        >
          {signed(current.points)}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
