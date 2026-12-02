"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import ProverbHint from "@/components/ProverbHint";
import { useTeams } from "@/components/TeamsProvider";
import DrawCanvas from "@/games/relay-draw/DrawCanvas";
import { useRelay, useRelayDrawing } from "@/hooks/useRelay";
import { useRelaySummary } from "@/hooks/useRelaySummary";
import { celebrate } from "@/lib/celebrate";
import { RESULT_LABEL, type RelayStep } from "@/lib/relay";
import { playBgm, playSfx, startTicking, stopTicking } from "@/lib/sound";
import type { RelayState } from "@/lib/types";

/**
 * 릴레이 그림 퀴즈 대형 화면.
 * ⚠️ 제시어는 판정이 끝나기 전에는 이 화면에 절대 나오지 않는다. (정답자가 이 화면을 보고 있다.)
 * 서버도 관리자 계정에는 그리는 팀원이 아닌 한 제시어를 주지 않는다.
 */
export default function RelayBoard({ version }: { version: number }) {
  const { round, step, serverNow, loaded } = useRelay({ watch: true, version });
  const { strokes } = useRelayDrawing(round, serverNow);
  useRelaySound(round, step);
  // 라운드가 끝날 때마다 팀별 결과가 바뀐다.
  const summary = useRelaySummary({ pollMs: 5000, refreshKey: `${version}:${round?.round_id}:${round?.status}` });

  if (!loaded || !step) return null;
  if (!round) return <Standings summary={summary} />;
  if (step.step === "ready") return <Announce round={round} serverNow={serverNow} />;
  if (step.step === "countdown") return <Countdown round={round} seconds={step.secondsLeft} />;

  return (
    <div className="flex min-h-0 flex-1 items-center gap-[2.5cqh]" aria-live="polite">
      <div className="flex min-w-0 flex-1 justify-center">
        <div className="w-[min(100%,84cqh)]">
          <DrawCanvas strokes={strokes} label="릴레이 그림" />
          {step.step !== "done" && round.hint && (
            <motion.div
              key={round.hint.level}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="mt-[1.6cqh]"
            >
              <p className="mb-[0.4cqh] text-center text-[2.6cqh] text-white/70">
                힌트 {round.hint.level === 1 ? "· 글자 수" : "· 첫 글자 (정답 점수 절반)"}
              </p>
              <ProverbHint hint={round.hint} big />
            </motion.div>
          )}
          <AnimatePresence>
            {step.step === "done" && <Reveal round={round} />}
          </AnimatePresence>
        </div>
      </div>
      <Side round={round} step={step} />
    </div>
  );
}

/** 라운드가 없을 때: 팀별 진행 현황 */
function Standings({ summary }: { summary: ReturnType<typeof useRelaySummary> }) {
  const teams = useTeams();
  return (
    <div className="m-auto w-full max-w-[120cqh] text-center">
      <p className="text-[5cqh] text-white/70">릴레이 그림 퀴즈</p>
      <p className="my-[2cqh] text-[8cqh] font-bold gold-text">다음 팀을 기다리는 중</p>
      {summary && (
        <ul className="mx-auto grid grid-cols-2 gap-[2cqh]">
          {summary.teams.map((t) => (
            <li
              key={t.team}
              className={`surface rounded-[2.2cqh] border-[0.5cqh] px-[2cqh] py-[1.6cqh] ${teams[t.team].border}`}
            >
              <p className={`text-[4cqh] font-bold ${teams[t.team].text}`}>{teams[t.team].name}</p>
              <p className="text-[3.4cqh] tabular-nums text-white/80">
                {t.done}/{summary.rounds_per_team}라운드 · 정답 {t.correct}
              </p>
              <p className="text-[5cqh] font-bold tabular-nums">{t.points}점</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 정답자 룰렛 추첨과 그리기 순서 발표 */
function Announce({ round, serverNow }: { round: RelayState; serverNow: number }) {
  const teams = useTeams();
  const team = teams[round.team];
  const announced = !!round.announce_at && serverNow >= Date.parse(round.announce_at);
  const guesser = announced ? (round.guesser?.name ?? null) : null;
  return (
    <div className="m-auto w-full max-w-[130cqh] text-center" aria-live="polite">
      <p className={`text-[5cqh] font-bold ${team.text}`}>
        {team.name} · {round.round_no}/{round.rounds_per_team}라운드
      </p>
      <p className="mt-[1cqh] text-[4cqh] text-white/70">정답자 추첨</p>
      <Roulette key={`${round.round_id}:${round.announce_at}`} names={round.candidates} landOn={guesser} />
      <AnimatePresence>
        {guesser && (
          <motion.div
            initial={{ opacity: 0, y: "3cqh" }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.6 }}
            className="mt-[3cqh]"
          >
            <p className="text-[3.6cqh] text-white/70">그리는 순서</p>
            <ol className="mt-[1cqh] flex flex-wrap justify-center gap-[1.4cqh]">
              {round.turns.map((t) => (
                <li key={t.seq} className="rounded-full bg-white/10 px-[2.4cqh] py-[1cqh] text-[3.6cqh] font-bold">
                  <span className="mr-[1cqh] text-gold">{t.seq}</span>
                  {t.name ?? "참가자"}
                </li>
              ))}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** 이름이 빠르게 바뀌다 서서히 느려지며 정답자에게 멈춘다. */
function Roulette({ names, landOn }: { names: string[]; landOn: string | null }) {
  const [shown, setShown] = useState(names[0] ?? "…");
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    if (!names.length) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let i = Math.floor(Math.random() * names.length);
    const slowdown = [140, 200, 280, 380, 520];
    let step = 0;
    const tick = () => {
      if (!active) return;
      if (landOn === null) {
        i = (i + 1) % names.length;
        setShown(names[i]);
        timer = setTimeout(tick, 80);
        return;
      }
      if (step >= slowdown.length) {
        setShown(landOn);
        setLanded(true);
        return;
      }
      i = (i + 1) % names.length;
      setShown(names[i]);
      timer = setTimeout(tick, slowdown[step++]);
    };
    tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [names, landOn]);

  useEffect(() => {
    if (landed) {
      playSfx("fanfare");
      celebrate();
    }
  }, [landed]);

  return (
    <motion.p
      animate={landed ? { scale: [1, 1.18, 1] } : { scale: 1 }}
      transition={{ duration: 0.6 }}
      className={`mt-[2cqh] min-h-[16cqh] text-[13cqh] font-bold leading-tight wrap-anywhere ${
        landed ? "gold-text" : "text-white/80"
      }`}
    >
      {shown}
    </motion.p>
  );
}

function Countdown({ round, seconds }: { round: RelayState; seconds: number }) {
  const team = useTeams()[round.team];
  return (
    <div className="m-auto text-center" aria-live="assertive">
      <p className={`text-[5cqh] font-bold ${team.text}`}>{team.name}</p>
      <AnimatePresence mode="popLayout">
        <motion.p
          key={seconds}
          initial={{ opacity: 0, scale: 1.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.35 }}
          className="text-[40cqh] font-bold leading-none gold-text"
        >
          {seconds}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

/** 오른쪽 패널: 지금 그리는 사람, 순서, 남은 시간 */
function Side({ round, step }: { round: RelayState; step: RelayStep }) {
  const team = useTeams()[round.team];
  const drawing = step.step === "drawing" ? step : null;
  const seconds = step.step === "drawing" || step.step === "answering" ? Math.max(Math.ceil(step.leftMs / 1000), 0) : null;
  const ratio =
    step.step === "drawing" || step.step === "answering" ? Math.min(Math.max(step.leftMs / step.durationMs, 0), 1) : 0;
  return (
    <aside className="flex w-[36cqh] shrink-0 flex-col gap-[2cqh] text-center">
      <p className={`text-[4cqh] font-bold ${team.text}`}>
        {team.name} · {round.round_no}/{round.rounds_per_team}라운드
      </p>

      {drawing && (
        <div>
          <p className="text-[3cqh] text-white/70">
            그리는 중 {drawing.turn.seq}/{drawing.total}
          </p>
          <p className="text-[6.5cqh] font-bold leading-tight gold-text wrap-anywhere">{drawing.turn.name ?? "참가자"}</p>
        </div>
      )}
      {step.step === "answering" && (
        <p className="text-[6cqh] font-bold leading-tight gold-text">
          정답을 말해
          <br />
          주세요!
        </p>
      )}
      {step.step === "judging" && <p className="text-[5cqh] font-bold text-white/80">판정 중…</p>}
      {step.step === "done" && (
        <p className={`text-[8cqh] font-bold ${round.result === "correct" ? "text-gold" : "text-red-300"}`}>
          {round.result ? RESULT_LABEL[round.result] : ""}
        </p>
      )}

      {seconds !== null && (
        <div role="timer" aria-label={`남은 시간 ${seconds}초`}>
          <p className={`text-[16cqh] font-bold leading-none tabular-nums ${ratio < 0.3 ? "text-red-300" : ""}`}>
            {seconds}
          </p>
          <div className="mt-[1cqh] h-[1.6cqh] overflow-hidden rounded-full bg-white/15">
            <div
              className={`h-full rounded-full ${ratio < 0.3 ? "bg-red-400" : "bg-gold"}`}
              style={{ width: `${ratio * 100}%` }}
            />
          </div>
        </div>
      )}

      <ol className="flex flex-col gap-[0.8cqh] text-left">
        {round.turns.map((t) => {
          const now = drawing?.turn.seq === t.seq;
          return (
            <li
              key={t.seq}
              className={`truncate rounded-[1.4cqh] px-[1.6cqh] py-[0.7cqh] text-[3cqh] ${
                now ? "bg-gold font-bold text-ink" : t.status === "skipped" ? "bg-white/5 text-white/30 line-through" : "bg-white/10"
              }`}
            >
              <span className="mr-[1cqh] opacity-70">{t.seq}</span>
              {t.name ?? "참가자"}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

/** 판정 후 정답 공개 */
function Reveal({ round }: { round: RelayState }) {
  const good = round.result === "correct";
  return (
    <motion.div
      initial={{ opacity: 0, y: "2cqh" }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="mt-[1.6cqh] text-center"
    >
      <p className="text-[3.4cqh] text-white/70">정답</p>
      <p className={`text-[12cqh] font-bold leading-tight wrap-anywhere ${good ? "gold-text" : "text-white"}`}>
        {round.word}
      </p>
      {good && <p className="text-[4.4cqh] font-bold text-gold">+{round.points}점!</p>}
      {round.result === "foul" && <p className="text-[3.6cqh] text-red-300">반칙 · 이번 라운드는 0점</p>}
    </motion.div>
  );
}

/** 그리는 동안 째깍 BGM, 차례가 바뀔 때 "띵", 카운트다운 "삑", 정답·오답 효과음 */
function useRelaySound(round: RelayState | null, step: RelayStep | null) {
  const kind = step?.step;
  const drawing = kind === "drawing";
  const idleLike = kind === "idle" || kind === "ready" || kind === "judging" || kind === "done";

  useEffect(() => {
    if (!drawing) return;
    startTicking();
    return () => stopTicking();
  }, [drawing]);

  useEffect(() => {
    playBgm(idleLike ? "bgm-lobby" : null);
  }, [idleLike]);

  const seq = step?.step === "drawing" ? step.turn.seq : null;
  const lastSeq = useRef<number | null>(null);
  useEffect(() => {
    if (seq !== null && seq !== lastSeq.current) playSfx("ding");
    lastSeq.current = seq;
  }, [seq]);

  const seconds = step?.step === "countdown" ? step.secondsLeft : null;
  useEffect(() => {
    if (seconds !== null) playSfx("beep");
  }, [seconds]);

  // 판정이 나는 순간에만 울린다. (이미 끝난 라운드를 처음 불러왔을 때는 울리지 않는다.)
  const roundId = round?.round_id;
  const status = round?.status;
  const result = round?.result;
  const before = useRef<{ id?: string; status?: string }>({});
  useEffect(() => {
    const prev = before.current;
    before.current = { id: roundId, status };
    if (status !== "done" || prev.id !== roundId || prev.status === "done") return;
    if (result === "correct") {
      playSfx("correct");
      playSfx("applause");
      celebrate();
    } else {
      playSfx("wrong");
    }
  }, [roundId, status, result]);
}
