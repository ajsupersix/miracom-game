"use client";

import { useEffect } from "react";
import ProverbHint from "@/components/ProverbHint";
import { useTeams } from "@/components/TeamsProvider";
import { useRelay, useRelayDrawing } from "@/hooks/useRelay";
import { RESULT_LABEL, turnsBefore, type RelayStep } from "@/lib/relay";
import type { RelayState, Team } from "@/lib/types";
import DrawCanvas from "./DrawCanvas";

type Props = { userId: string; team: Team; version: number; ended: boolean };

/** 릴레이 그림 퀴즈 참가자 화면. 역할(그리는 사람 / 정답자 / 구경)에 따라 보이는 것이 다르다. */
export default function RelayPlay({ userId, team, version, ended }: Props) {
  const teams = useTeams();
  const { round, step, serverNow, loaded } = useRelay({ version });
  const { strokes, draw, startSending } = useRelayDrawing(round, serverNow);

  const myTurn = step?.step === "drawing" && step.turn.user_id === userId ? step.turn : null;
  const mySeq = myTurn?.seq;

  // 내 차례가 시작되면 진동하고, 그 동안 그림을 모아 보낸다.
  useEffect(() => {
    if (mySeq === undefined) return;
    navigator.vibrate?.([250, 100, 250]);
    return startSending(mySeq);
  }, [mySeq, startSending]);

  if (!loaded || !step) return <Screen title="불러오는 중…" />;

  if (!round) {
    return (
      <Screen
        title={ended ? "릴레이 그림 퀴즈 종료" : "릴레이 그림 퀴즈"}
        detail={
          ended
            ? "점수는 리더보드에서 확인하세요."
            : "팀이 한 팀씩 차례로 진행합니다. 사회자가 우리 팀을 정하면 시작해요!"
        }
      />
    );
  }

  const mine = round.team === team;
  const owner = teams[round.team];
  const head = (
    <p className={`text-lg font-bold ${owner.text}`}>
      {owner.name} · {round.round_no}/{round.rounds_per_team}라운드
    </p>
  );

  // 판정이 끝나면 모두에게 제시어와 결과를 보여 준다.
  if (round.status === "done") {
    const good = round.result === "correct";
    return (
      <Screen title={round.result ? RESULT_LABEL[round.result] : ""} titleClass={good ? "text-gold" : "text-danger"}>
        {head}
        {round.word && (
          <p className="text-2xl">
            제시어 <strong className="text-gold">{round.word}</strong>
          </p>
        )}
        {good && <p className="text-xl text-gold">+{round.points}점</p>}
        {round.result === "foul" && <p className="text-white/70">글자나 숫자를 써서 이번 라운드는 0점입니다.</p>}
        <DrawCanvas strokes={strokes} label="완성된 그림" />
      </Screen>
    );
  }

  if (round.status === "ready") return <Ready round={round} mine={mine} head={head} />;

  // ── 진행 중 ──
  const timer = <Timer step={step} />;
  if (step.step === "countdown") {
    return (
      <Screen title={String(step.secondsLeft)} titleClass="text-8xl text-gold">
        {head}
        <p className="text-xl">
          {round.role === "guesser" ? "곧 시작합니다. 앞의 화면을 보세요!" : "곧 시작합니다. 준비하세요!"}
        </p>
      </Screen>
    );
  }

  if (round.role === "guesser") {
    return (
      <Screen
        title={step.step === "answering" ? "정답을 말해 주세요!" : "앞의 화면을 보세요!"}
        titleClass="text-gold"
      >
        {head}
        {timer}
        {round.hint && <ProverbHint hint={round.hint} />}
        <p className="text-white/70">그림을 보고 제시어를 맞혀 보세요. 제시어는 이 화면에 나오지 않아요.</p>
      </Screen>
    );
  }

  const wait = turnsBefore(round, userId, serverNow);
  const status =
    step.step === "answering"
      ? "정답을 말해 주세요!"
      : step.step === "judging"
        ? "사회자가 판정 중이에요…"
        : myTurn
          ? "내 차례! 그려 주세요"
          : round.role === "drawer"
            ? wait === null
              ? "내 차례는 끝났어요"
              : `다음 차례까지 ${wait}명`
            : `${owner.name} 그림 퀴즈 진행 중`;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 px-4 py-4 text-center" aria-live="polite">
      {head}
      {round.role === "drawer" && round.word && (
        <p className="surface rounded-2xl border border-gold/60 py-3 text-lg text-white/80">
          제시어 <strong className="ml-1 text-3xl text-gold">{round.word}</strong>
        </p>
      )}
      <p className={`text-xl font-bold ${myTurn ? "text-gold" : "text-white"}`}>{status}</p>
      {round.role !== "drawer" && round.hint && <ProverbHint hint={round.hint} />}
      {timer}
      <DrawCanvas
        strokes={strokes}
        enabled={!!myTurn}
        onPoints={(sid, pts) => mySeq !== undefined && draw(mySeq, sid, pts)}
        label="그림"
      />
      {step.step === "drawing" && !myTurn && (
        <p className="text-sm text-white/70">
          {step.turn.seq}/{step.total}번째 · {step.turn.name ?? "참가자"} 님이 그리는 중
        </p>
      )}
      {round.role === "other" && !mine && <p className="text-sm text-white/65">다른 팀 그림을 구경 중이에요.</p>}
      {mine && round.role === "other" && (
        <p className="text-sm text-white/65">이번 라운드에는 참여하지 않았어요. 구경해 주세요.</p>
      )}
    </main>
  );
}

function Ready({ round, mine, head }: { round: RelayState; mine: boolean; head: React.ReactNode }) {
  if (round.role === "guesser") {
    return (
      <Screen title="당신은 정답자!" titleClass="text-gold">
        {head}
        <p className="text-lg">팀원들의 그림을 보고 제시어를 맞혀 주세요.</p>
        <p className="text-2xl font-bold">시작하면 앞의 화면을 보세요</p>
        <p className="text-white/70">제시어는 이 화면에 나오지 않아요.</p>
      </Screen>
    );
  }
  if (round.role === "drawer") {
    return (
      <Screen title="그리는 순서가 정해졌어요" titleClass="text-gold">
        {head}
        <p className="text-lg">
          정답자 <strong className="text-gold">{round.guesser?.name ?? "-"}</strong>
        </p>
        <ol className="w-full space-y-1 text-left">
          {round.turns.map((t) => (
            <li key={t.seq} className="surface rounded-2xl px-4 py-2">
              <span className="mr-2 text-gold">{t.seq}번</span>
              {t.name ?? "참가자"}
            </li>
          ))}
        </ol>
        <p className="text-sm text-white/70">
          {round.turns.length}명이 이어서 그립니다. 내 순서가 되면 진동으로 알려 드려요.
        </p>
      </Screen>
    );
  }
  return (
    <Screen title={mine ? "우리 팀 차례예요!" : "다른 팀이 곧 시작해요"}>
      {head}
      <p className="text-white/70">
        {mine ? "정답자와 그리기 순서를 추첨하고 있어요." : "프로젝터 화면에서 그림 퀴즈를 구경해 주세요."}
      </p>
    </Screen>
  );
}

/** 남은 시간 막대 */
function Timer({ step }: { step: RelayStep }) {
  if (step.step !== "drawing" && step.step !== "answering") return null;
  const seconds = Math.max(Math.ceil(step.leftMs / 1000), 0);
  const ratio = Math.min(Math.max(step.leftMs / step.durationMs, 0), 1);
  return (
    <div role="timer" aria-label={`남은 시간 ${seconds}초`}>
      <p className="text-4xl font-bold tabular-nums">{seconds}초</p>
      <div className="mt-1 h-3 overflow-hidden rounded-full bg-white/15">
        <div
          className={`h-full rounded-full ${ratio < 0.3 ? "bg-danger-line" : "bg-gold"}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

function Screen({
  title,
  titleClass = "",
  detail,
  children,
}: {
  title: string;
  titleClass?: string;
  detail?: string;
  children?: React.ReactNode;
}) {
  return (
    <main
      className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-xl flex-col items-center justify-center gap-4 px-6 py-8 text-center"
      aria-live="polite"
    >
      <h1 className={`text-3xl font-bold wrap-anywhere ${titleClass}`}>{title}</h1>
      {detail && <p className="text-lg text-white/70">{detail}</p>}
      {children}
    </main>
  );
}
