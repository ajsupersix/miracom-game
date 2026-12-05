"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import ProverbHint from "@/components/ProverbHint";
import TeamName from "@/components/TeamName";
import { useTeams } from "@/components/TeamsProvider";
import DrawCanvas from "@/games/relay-draw/DrawCanvas";
import { useRelay, useRelayDrawing } from "@/hooks/useRelay";
import { useRelaySummary } from "@/hooks/useRelaySummary";
import { celebrate } from "@/lib/celebrate";
import { CANVAS_RATIO, RESULT_LABEL, type RelayStep } from "@/lib/relay";
import { playBgm, playSfx, startTicking, stopTicking } from "@/lib/sound";
import type { RelayState, RelayStroke } from "@/lib/types";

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
  return <RelayStage round={round} step={step} strokes={strokes} />;
}

/**
 * 그리는 중 → 답변 → 판정 → 정답 공개 화면. 게임 구역을 세 줄로 나누고 크기를 고정한다. (구역 사이 40px)
 *   위(96px): 팀·그리는 사람 / 가운데: 순서 · 캔버스(4:3) · 타이머 / 아래(192px): 힌트와 정답 자리
 * 단계가 바뀌어도 줄의 높이와 캔버스 위치·크기는 변하지 않는다. 바뀌는 것은 구역 안의 내용뿐이다.
 * (정답 영역을 필요할 때 덧붙이면 세로 가운데 정렬 때문에 캔버스가 위로 밀려 올라가 화면이 깨졌다.)
 */
export function RelayStage({ round, step, strokes }: { round: RelayState; step: RelayStep; strokes: RelayStroke[] }) {
  const team = useTeams()[round.team];
  const drawing = step.step === "drawing" ? step : null;
  const timed = step.step === "drawing" || step.step === "answering" ? step : null;
  const seconds = timed ? Math.max(Math.ceil(timed.leftMs / 1000), 0) : null;
  const ratio = timed ? Math.min(Math.max(timed.leftMs / timed.durationMs, 0), 1) : 0;
  const done = step.step === "done";
  const good = done && round.result === "correct";

  return (
    <div className="grid min-h-0 flex-1 grid-rows-[96px_minmax(0,1fr)_192px] gap-10 overflow-hidden" aria-live="polite">
      {/* 위: 팀, 지금 그리는 사람 */}
      <header className="flex items-center gap-10">
        <div className="w-[400px] shrink-0">
          <TeamName name={team.name} size="40px" className={team.text} />
          <p className="text-2xl text-white/70">
            {round.round_no}/{round.rounds_per_team}라운드
          </p>
        </div>
        <div className="flex min-w-0 flex-1 items-baseline justify-center gap-6 whitespace-nowrap">
          {drawing && (
            <>
              <span className="text-[28px] text-white/70">
                그리는 중 {drawing.turn.seq}/{drawing.total}
              </span>
              <span className="truncate text-[56px] font-bold leading-tight gold-text">{drawing.turn.name ?? "참가자"}</span>
            </>
          )}
          {step.step === "answering" && <span className="text-[56px] font-bold gold-text">정답을 말해 주세요!</span>}
          {step.step === "judging" && <span className="text-[56px] font-bold text-white/80">판정 중…</span>}
          {done && (
            <span className={`text-[64px] font-bold ${good ? "gold-text" : "text-danger"}`}>
              {round.result ? RESULT_LABEL[round.result] : ""}
            </span>
          )}
        </div>
        <div className="w-[400px] shrink-0" aria-hidden />
      </header>

      {/* 가운데: 순서 · 캔버스 · 타이머. 양옆 칸의 너비가 고정이라 캔버스 위치가 변하지 않는다. */}
      <div className="flex min-h-0 gap-10">
        <ol className="flex w-[260px] shrink-0 flex-col justify-center gap-3 text-left">
          {round.turns.map((t) => {
            const now = drawing?.turn.seq === t.seq;
            return (
              <li
                key={t.seq}
                className={`truncate rounded-2xl px-5 py-2 text-[28px] ${
                  now ? "bg-gold font-bold text-ink" : t.status === "skipped" ? "text-white/55 line-through" : "text-white/80"
                }`}
              >
                <span className="mr-3 opacity-70">{t.seq}</span>
                {t.name ?? "참가자"}
              </li>
            );
          })}
        </ol>

        {/* 이 칸의 크기(cqw·cqh)를 기준으로 4:3 캔버스를 가운데에 맞춘다. */}
        <div className="@container-size min-w-0 flex-1">
          <div className="grid size-full place-items-center">
            <DrawCanvas
              strokes={strokes}
              label="릴레이 그림"
              width={`min(100cqw, ${(100 * CANVAS_RATIO).toFixed(2)}cqh)`}
              className={good ? "shadow-[0_0_48px_rgba(229,192,123,0.55)]" : ""}
            />
          </div>
        </div>

        <div
          role="timer"
          aria-label={seconds === null ? undefined : `남은 시간 ${seconds}초`}
          className="flex w-[260px] shrink-0 flex-col items-center justify-center text-center"
        >
          {seconds !== null && (
            <>
              <p className={`text-[144px] font-bold leading-none tabular-nums ${ratio < 0.3 ? "text-danger" : ""}`}>{seconds}</p>
              <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-white/15">
                <div className={`h-full rounded-full ${ratio < 0.3 ? "bg-danger-line" : "bg-gold"}`} style={{ width: `${ratio * 100}%` }} />
              </div>
            </>
          )}
        </div>
      </div>

      <AnswerBar round={round} step={step} />
    </div>
  );
}

/** 제시어 글자 수에 맞춘 글자 크기(px). 속담은 길어서 두 줄까지 쓴다. */
const answerSize = (length: number) => (length <= 6 ? 112 : length <= 10 ? 88 : length <= 14 ? 72 : 56);

/**
 * 아래 구역. 높이가 항상 같고, 진행 중에는 "그리는 중…" 또는 힌트, 판정이 나면 정답과 점수가 같은 자리에 나온다.
 * 왼쪽(이름표)·오른쪽(점수) 칸도 너비가 고정이라 내용이 바뀌어도 가운데 글자가 밀리지 않는다.
 */
function AnswerBar({ round, step }: { round: RelayState; step: RelayStep }) {
  const done = step.step === "done";
  const good = done && round.result === "correct";
  const hint = !done ? round.hint : null;
  const label = done ? "정답" : hint ? (hint.level === 1 ? "힌트 · 글자 수" : "힌트 · 첫 글자") : "그림 퀴즈";
  const progress =
    step.step === "answering" ? "정답을 말해 주세요!" : step.step === "judging" ? "판정을 기다리는 중…" : "그리는 중…";

  return (
    <div className="flex items-center gap-8 overflow-hidden rounded-3xl bg-white/5 px-8 py-8">
      <p className="w-[150px] shrink-0 text-2xl text-white/70">{label}</p>
      <motion.div
        key={done ? "done" : (hint?.level ?? 0)}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
        className="flex min-w-0 flex-1 items-center justify-center text-center"
      >
        {done ? (
          <p
            className={`line-clamp-2 font-bold leading-tight wrap-anywhere ${good ? "gold-text gold-shimmer" : "text-white"}`}
            style={{ fontSize: answerSize([...(round.word ?? "")].length) }}
          >
            {round.word}
          </p>
        ) : hint ? (
          <ProverbHint hint={hint} big />
        ) : (
          <p className="text-[56px] font-bold text-white/80">{progress}</p>
        )}
      </motion.div>
      <p className="w-[250px] shrink-0 text-right">
        {done && good && <span className="block text-[64px] font-bold leading-tight text-gold">+{round.points}점!</span>}
        {done && round.result === "foul" && <span className="block text-[32px] text-danger">반칙 · 0점</span>}
        {done && !good && round.result !== "foul" && <span className="block text-[40px] text-white/65">0점</span>}
        {round.hint_level >= 2 && (
          <span className="block text-2xl text-white/65">{done ? "힌트 사용 · 절반" : "정답 시 점수 절반"}</span>
        )}
      </p>
    </div>
  );
}

/** 라운드가 없을 때: 팀별 진행 현황 */
function Standings({ summary }: { summary: ReturnType<typeof useRelaySummary> }) {
  const teams = useTeams();
  return (
    <div className="m-auto w-full max-w-[1296px] text-center">
      <p className="text-[56px] text-white/70">릴레이 그림 퀴즈</p>
      <p className="my-6 text-[88px] font-bold gold-text">다음 팀을 기다리는 중</p>
      {summary && (
        <ul className="mx-auto grid grid-cols-2 gap-x-20 gap-y-14">
          {summary.teams.map((t) => (
            <li
              key={t.team}
              className={`border-l-[6px] pl-8 text-left ${teams[t.team].border}`}
            >
              <TeamName name={teams[t.team].name} size="40px" className={teams[t.team].text} />
              <p className="text-[36px] tabular-nums text-white/80">
                {t.done}/{summary.rounds_per_team}라운드 · 정답 {t.correct}
              </p>
              <p className="text-[56px] font-bold tabular-nums">{t.points}점</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const LAND_EARLY_MS = 3500;

/** 정답자 룰렛 추첨과 그리기 순서 발표 */
function Announce({ round, serverNow }: { round: RelayState; serverNow: number }) {
  const teams = useTeams();
  const team = teams[round.team];
  // 서버 공개 시각(배정 후 5초)보다 앞당겨 멈춰서, 이름이 도는 연출이 약 3초에 끝난다. (대시보드는 관리자라 정답자를 미리 받는다.)
  const announced = !!round.announce_at && serverNow >= Date.parse(round.announce_at) - LAND_EARLY_MS;
  const guesser = announced ? (round.guesser?.name ?? null) : null;
  // 그리기 순서는 룰렛이 정답자에게 멈추는 순간 함께 보여 준다.
  const rouletteKey = `${round.round_id}:${round.announce_at}`;
  const [landedKey, setLandedKey] = useState<string | null>(null);
  const landed = landedKey === rouletteKey;
  return (
    <div className="m-auto w-full max-w-[1400px] text-center" aria-live="polite">
      <TeamName name={team.name} size="56px" className={`text-center ${team.text}`} />
      <p className="text-[32px] text-white/70">
        {round.round_no}/{round.rounds_per_team}라운드
      </p>
      <p className="mt-3 text-[44px] text-white/70">정답자 추첨</p>
      <Roulette
        key={rouletteKey}
        names={round.candidates}
        landOn={guesser}
        onLanded={() => setLandedKey(rouletteKey)}
      />
      <AnimatePresence>
        {guesser && landed && (
          <motion.div
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="mt-8"
          >
            <p className="text-[40px] text-white/70">그리는 순서</p>
            <ol className="mt-3 flex flex-wrap justify-center gap-4">
              {round.turns.map((t) => (
                <li key={t.seq} className="rounded-full bg-white/10 px-6 py-3 text-[40px] font-bold">
                  <span className="mr-3 text-gold">{t.seq}</span>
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
function Roulette({
  names,
  landOn,
  onLanded,
}: {
  names: string[];
  landOn: string | null;
  onLanded?: () => void;
}) {
  const [shown, setShown] = useState(names[0] ?? "…");
  const [landed, setLanded] = useState(false);
  const onLandedRef = useRef(onLanded);
  useEffect(() => {
    onLandedRef.current = onLanded;
  });

  // 상태를 1초마다 다시 읽으면 배열이 새로 만들어진다. 내용이 같으면 감속을 처음부터 다시 하지 않도록 문자열로 비교한다.
  const namesKey = names.join("\n");
  useEffect(() => {
    const names = namesKey ? namesKey.split("\n") : [];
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
  }, [namesKey, landOn]);

  useEffect(() => {
    if (landed) {
      playSfx("fanfare");
      celebrate();
      onLandedRef.current?.();
    }
  }, [landed]);

  return (
    <motion.p
      animate={landed ? { scale: [1, 1.18, 1] } : { scale: 1 }}
      transition={{ duration: 0.6 }}
      className={`mt-5 min-h-[176px] text-[140px] font-bold leading-tight wrap-anywhere ${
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
      <TeamName name={team.name} size="56px" className={`text-center ${team.text}`} />
      <AnimatePresence mode="popLayout">
        <motion.p
          key={seconds}
          initial={{ opacity: 0, scale: 1.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.35 }}
          className="text-[432px] font-bold leading-none gold-text"
        >
          {seconds}
        </motion.p>
      </AnimatePresence>
    </div>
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
