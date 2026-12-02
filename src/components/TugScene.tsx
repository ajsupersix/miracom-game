"use client";

import { motion, useAnimationFrame, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useRef } from "react";
import TeamName from "@/components/TeamName";
import { useTeams } from "@/components/TeamsProvider";
import { celebrate } from "@/lib/celebrate";
import { MATCH_LABEL, ropePosition, ropeStep, ropeWobble, teamValue, type TugStep } from "@/lib/tug";
import type { MatchSlot, Team, TugState } from "@/lib/types";

/** 깃발이 가운데에서 움직일 수 있는 최대 거리 (장면 폭의 %) */
const TRAVEL = 40;

type Props = {
  round: TugState | null;
  step: TugStep | null;
  loaded: boolean;
  /** 공개된 승리 팀 (직접 지정 포함) */
  winner: Team | null;
  /** 판이 없을 때(경기 사이) 보여 줄 다음 경기의 두 팀 */
  upcoming?: { slot: MatchSlot; team_a: Team | null; team_b: Team | null } | null;
};

/** 대형 화면과 사회자 화면의 줄다리기 장면. 크기는 모두 장면 폭(cqw) 기준이다. */
export default function TugScene({ round, step, loaded, winner: revealed, upcoming = null }: Props) {
  // 행사 상태보다 판 결과가 먼저 도착해도 바로 승리 팀을 보여 준다.
  const winner = revealed ?? (round?.status === "done" ? round.winner_team : null);
  const teams = useTeams();
  const running = round?.status === "running";
  // 왼쪽은 그 경기의 team_a, 오른쪽은 team_b
  const left = round?.team_a ?? upcoming?.team_a ?? null;
  const right = round?.team_b ?? upcoming?.team_b ?? null;
  const slot = round?.match_slot ?? upcoming?.slot ?? null;
  const target = winner ? (winner === left ? -1 : 1) : round ? ropePosition(round, round.win_metric) : 0;
  const close = running && step?.step === "running";

  useEffect(() => {
    if (winner) celebrate();
  }, [winner]);

  const status = winner
    ? ""
    : !round
      ? loaded
        ? "진행 중인 경기가 없습니다"
        : "불러오는 중…"
      : !running
        ? "무승부! 다시 겨룹니다"
        : step?.step === "countdown"
          ? "준비!"
          : step?.step === "running"
            ? "당겨!"
            : "집계 중…";
  const clock =
    running && step?.step === "countdown"
      ? step.count
      : running && step?.step === "running"
        ? Math.ceil(step.leftMs / 1000)
        : winner || (round && !running)
          ? "끝"
          : "–";

  return (
    <div className="@container w-full">
      <div className="relative aspect-[7/4] w-full overflow-hidden rounded-[2cqw] border border-white/15">
        {/* 좌우 팀 영역과 가운데 중심선 */}
        <div className={`absolute inset-y-0 left-0 w-1/2 ${left ? teams[left].soft : ""}`} />
        <div className={`absolute inset-y-0 right-0 w-1/2 ${right ? teams[right].soft : ""}`} />
        <div className="absolute bottom-0 left-1/2 top-[34%] -translate-x-1/2 border-l-[0.5cqw] border-dashed border-white/70" />

        <div className="absolute inset-x-0 top-0 grid grid-cols-3 items-start pt-[1.5cqw] text-center">
          <TeamTotal team={left} round={round} side="a" />
          <div>
            <p className="text-[2.5cqw] text-white/70">
              {slot && <span className="font-bold text-gold">{MATCH_LABEL[slot]} · </span>}
              {running && step?.step === "countdown" ? "시작까지" : "남은 시간"}
            </p>
            <p className="text-[13cqw] font-bold leading-none tabular-nums text-gold" role="timer">
              {clock}
            </p>
          </div>
          <TeamTotal team={right} round={round} side="b" />
        </div>

        <Rope target={target} shake={close} />

        <p className="absolute inset-x-0 bottom-[2cqw] text-center text-[5cqw] font-bold" role="status">
          {status}
        </p>

        {winner && (
          <motion.div
            key={winner}
            // 깃발이 끝까지 끌려간 뒤에 발표한다.
            initial={{ opacity: 0, scale: 0.3 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.9, type: "spring", stiffness: 160, damping: 12 }}
            className="absolute inset-x-[16%] bottom-[3cqw]"
          >
            <p
              className={`rounded-[3cqw] border-[0.6cqw] border-white px-[2cqw] py-[2cqw] text-center font-bold leading-tight text-white wrap-anywhere ${
                [...teams[winner].name].length > 8 ? "text-[5cqw]" : [...teams[winner].name].length > 5 ? "text-[6.5cqw]" : "text-[10cqw]"
              } ${teams[winner].bg}`}
              role="status"
            >
              {teams[winner].name} 승리!
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
}

/** 밧줄과 깃발. 목표 위치를 매 프레임 부드럽게 따라가고, 접전이면 흔들린다. */
function Rope({ target, shake }: { target: number; shake: boolean }) {
  const reduced = useReducedMotion();
  const position = useRef(0);
  const offset = useMotionValue(0);
  const x = useTransform(offset, (value) => `${value}%`);

  useAnimationFrame((time, delta) => {
    position.current = ropeStep(position.current, target, delta);
    const wobble = shake && !reduced ? ropeWobble(target, time) : 0;
    offset.set(position.current * TRAVEL + wobble);
  });

  return (
    <motion.div className="absolute inset-0" style={{ x }} aria-hidden data-testid="tug-rope">
      {/* 밧줄은 화면 밖까지 이어지도록 양옆으로 넓게 그린다. */}
      <div className="absolute -inset-x-1/2 top-[66%] h-[2.6cqw] rounded-full bg-[repeating-linear-gradient(115deg,#d9b57c_0_1.2cqw,#8d6b3f_1.2cqw_2.4cqw)] shadow-lg" />
      <div className="absolute left-1/2 top-[44%] h-[26%] w-[0.9cqw] -translate-x-1/2 rounded-full bg-white" />
      <div className="absolute left-1/2 top-[44%] h-[7cqw] w-[10cqw] bg-gold [clip-path:polygon(0_0,100%_50%,0_100%)]" />
      <div className="absolute left-1/2 top-[66%] size-[4cqw] -translate-x-1/2 -translate-y-[0.7cqw] rounded-full border-[0.7cqw] border-white bg-gold" />
    </motion.div>
  );
}

function TeamTotal({ team, round, side }: { team: Team | null; round: TugState | null; side: "a" | "b" }) {
  const teams = useTeams();
  if (!team) return <p className="text-[4.5cqw] font-bold text-white/40">미정</p>;
  const taps = (side === "a" ? round?.a_taps : round?.b_taps) ?? 0;
  const players = (side === "a" ? round?.a_players : round?.b_players) ?? 0;

  return (
    <div>
      <div className="flex items-baseline justify-center gap-[0.8cqw] px-[1cqw]">
        <TeamName name={teams[team].name} size="4.5cqw" className={`min-w-0 text-center ${teams[team].text}`} />
        <span className="shrink-0 text-[2.5cqw] text-white/70">{players}명</span>
      </div>
      <p className="text-[12cqw] font-bold leading-none tabular-nums">{taps}</p>
      {round?.win_metric === "average" && (
        <p className="text-[2.5cqw] tabular-nums text-white/80">1인당 {teamValue(taps, players, "average").toFixed(1)}회</p>
      )}
    </div>
  );
}
