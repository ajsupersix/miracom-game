"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { celebrate } from "@/lib/celebrate";
import { createClient } from "@/lib/supabase/client";
import type { Attempt } from "@/lib/types";
import type { PlayProps } from "../registry";
import { formatCs, formatDiff, runningDisplay } from "./format";

type Phase = "idle" | "starting" | "running" | "sending" | "sendFailed" | "result";
type Result = { status: "valid" | "rejected"; result_value: number };

const START_ERRORS: Record<string, string> = {
  NO_ATTEMPTS_LEFT: "도전 횟수를 모두 사용했습니다.",
  GAME_CLOSED: "지금은 참여할 수 없습니다. 진행자의 안내를 기다려 주세요.",
  TEAM_REQUIRED: "팀이 배정되지 않았습니다. 관리자에게 문의하세요.",
};

const STATUS_LABEL: Record<Attempt["status"], string> = {
  valid: "",
  rejected: "무효",
  running: "중단",
  abandoned: "중단",
};

/** 실수로 두 번 누르는 것을 막는 시간 */
const GUARD_MS = 700;

export default function Stopwatch({ game, initialAttempts, open }: PlayProps) {
  const [attempts, setAttempts] = useState(initialAttempts);
  const [used, setUsed] = useState(initialAttempts.length);
  const [phase, setPhase] = useState<Phase>("idle");
  const [display, setDisplay] = useState("0.00");
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState("");
  const [guarded, setGuarded] = useState(false);

  // 이벤트 처리에서 최신 값을 바로 읽어야 하므로 ref로 둔다.
  const phaseRef = useRef<Phase>("idle");
  const attemptRef = useRef({ id: "", startedAt: 0, elapsedMs: 0 });
  const pressedInRef = useRef<Phase | null>(null);

  const blindAfterMs = game.config.blind_after_ms ?? 5000;
  const left = Math.max(game.max_attempts - used, 0);
  const target = formatCs(game.target_value);

  function go(next: Phase) {
    phaseRef.current = next;
    setPhase(next);
  }

  function guard() {
    setGuarded(true);
    setTimeout(() => setGuarded(false), GUARD_MS);
  }

  useEffect(() => {
    if (phase !== "running") return;
    let frame = 0;
    const tick = () => {
      setDisplay(runningDisplay(performance.now() - attemptRef.current.startedAt, blindAfterMs));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, blindAfterMs]);

  async function refreshAttempts() {
    const { data } = await createClient()
      .from("attempts")
      .select("id, attempt_no, result_value, status")
      .eq("game_id", game.id)
      .order("attempt_no")
      .returns<Attempt[]>();
    if (data) {
      setAttempts(data);
      setUsed(data.length);
    }
  }

  async function start() {
    if (!["idle", "result"].includes(phaseRef.current) || left === 0 || !open) return;
    go("starting");
    setResult(null);
    setMessage("");
    setDisplay("0.00");

    const { data, error } = await createClient().rpc("start_attempt", { p_game_id: game.id }).single<{
      attempt_id: string;
      attempts_used: number;
    }>();

    if (error) {
      const code = Object.keys(START_ERRORS).find((c) => error.message.includes(c));
      setMessage(code ? START_ERRORS[code] : "시작하지 못했습니다. 네트워크를 확인하고 남은 횟수를 확인해 주세요.");
      // 응답만 유실되고 서버에서는 차감됐을 수 있다.
      await refreshAttempts();
      go("idle");
      return;
    }
    setUsed(data.attempts_used);
    attemptRef.current = { id: data.attempt_id, startedAt: performance.now(), elapsedMs: 0 };
    guard();
    go("running");
  }

  function stop() {
    if (phaseRef.current !== "running") return;
    const elapsedMs = Math.round(performance.now() - attemptRef.current.startedAt);
    if (elapsedMs < GUARD_MS) return;
    attemptRef.current.elapsedMs = elapsedMs;
    go("sending");
    void send();
  }

  async function send() {
    go("sending");
    setMessage("");
    const { id, elapsedMs } = attemptRef.current;

    for (let retry = 0; retry < 3; retry++) {
      const { data, error } = await createClient()
        .rpc("stop_attempt", { p_attempt_id: id, p_client_ms: elapsedMs })
        .single<Result>();

      if (!error) {
        setResult(data);
        setDisplay(formatCs(data.result_value));
        if (data.status === "valid" && data.result_value === game.target_value) celebrate();
        await refreshAttempts();
        guard();
        go("result");
        return;
      }
      const closed = error.message.includes("STAGE_CLOSED");
      if (closed || error.message.includes("ATTEMPT_CLOSED")) {
        setMessage(
          closed
            ? "게임이 종료되어 이번 기록은 반영되지 않았습니다."
            : "다른 화면에서 새 도전이 시작되어 이번 기록은 반영되지 않았습니다.",
        );
        setDisplay(formatCs(Math.floor(elapsedMs / 10)));
        await refreshAttempts();
        guard();
        go("idle");
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * (retry + 1)));
    }
    setDisplay(formatCs(Math.floor(elapsedMs / 10)));
    setMessage("기록을 전송하지 못했습니다. 화면을 닫지 말고 다시 전송해 주세요.");
    go("sendFailed");
  }

  const exact = result?.status === "valid" && result.result_value === game.target_value;

  const button = {
    idle: { label: left === 0 ? "도전 완료" : "시작", disabled: left === 0 || !open },
    starting: { label: "준비 중…", disabled: true },
    running: { label: "정지", disabled: guarded },
    sending: { label: "기록 확인 중…", disabled: true },
    sendFailed: { label: "다시 전송", disabled: false },
    result: { label: left === 0 ? "도전 완료" : open ? "다시 도전" : "게임 종료", disabled: guarded || left === 0 || !open },
  }[phase];

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-xl select-none flex-col px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{game.title}</h1>
          <p className="mt-1 text-sm text-white/70">
            {formatCs(blindAfterMs / 10).replace(/\.00$/, "")}초부터 숫자가 가려집니다.
          </p>
        </div>
        <p className="shrink-0 text-right" aria-live="polite">
          <span className="block text-sm text-white/70">남은 도전</span>
          <span className="text-3xl font-bold text-gold tabular-nums">{left}</span>
          <span className="text-white/70"> / {game.max_attempts}</span>
        </p>
      </div>

      <section className="flex flex-1 flex-col items-center justify-center py-6 text-center">
        <p className="text-white/70">
          목표 <span className="font-bold text-gold">{target}초</span>
        </p>
        <p
          className={`my-2 text-[26vw] font-bold leading-none tabular-nums sm:text-9xl ${exact ? "gold-text gold-shimmer" : ""}`}
          data-testid="stopwatch-display"
        >
          {display}
        </p>
        <div className="min-h-24" aria-live="polite">
          {phase === "result" && result?.status === "valid" && (
            <>
              <p className="text-2xl font-bold text-gold">
                {exact ? "정확히 맞혔습니다. 축하합니다!" : `차이 ${formatDiff(result.result_value - game.target_value)}초`}
              </p>
              <p className="mt-2 text-sm text-white/70">가장 가까운 기록 하나가 순위에 반영됩니다.</p>
            </>
          )}
          {phase === "result" && result?.status === "rejected" && (
            <p className="text-danger">
              <strong className="block text-xl">기록 무효</strong>
              서버 확인 시간과 차이가 커서 반영되지 않았습니다. 네트워크 문제라면 진행자에게 알려 주세요.
            </p>
          )}
          {message && (
            <p role="alert" className="text-danger">
              {message}
            </p>
          )}
          {phase === "idle" && !message && (
            <p className="text-white/70">
              {!open
                ? "게임이 종료됐습니다. 결과 발표를 기다려 주세요."
                : left === 0
                  ? START_ERRORS.NO_ATTEMPTS_LEFT
                  : "시작을 누르는 순간 도전 1회가 차감됩니다."}
            </p>
          )}
        </div>

        {attempts.length > 0 && (
          <ol className="mt-4 flex flex-wrap justify-center gap-2 text-sm">
            {attempts.map((a, i) => {
              // 진행 중인 도전은 결과가 나오기 전까지 숨긴다.
              if (a.status === "running" && a.id === attemptRef.current.id) return null;
              return (
                <li key={a.id} className="rounded-full border border-white/15 px-3 py-1 tabular-nums text-white/80">
                  {i + 1}회 {a.status === "valid" ? `${formatCs(a.result_value!)}초` : STATUS_LABEL[a.status]}
                </li>
              );
            })}
          </ol>
        )}
        <Link href="/leaderboard" className="mt-2 inline-flex min-h-12 items-center px-4 text-sm text-white/70 underline underline-offset-4">
          리더보드 보기
        </Link>
      </section>

      <button
        type="button"
        disabled={button.disabled}
        // 정지는 손가락이 닿는 순간 측정한다.
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          pressedInRef.current = phaseRef.current;
          stop();
        }}
        onClick={(e) => {
          // detail 0은 키보드 입력. 터치·마우스는 누른 시점의 상태를 기준으로 해서
          // 정지한 손가락을 뗄 때 다음 도전이 시작되지 않게 한다.
          const pressedIn = e.detail === 0 ? phaseRef.current : pressedInRef.current;
          if (pressedIn !== phaseRef.current) return;
          if (pressedIn === "running") stop();
          else if (pressedIn === "sendFailed") void send();
          else void start();
        }}
        className={`h-32 w-full touch-manipulation rounded-3xl text-4xl font-bold shadow-lg transition active:scale-96 disabled:opacity-50 ${
          phase === "running" ? "bg-gold text-ink" : "bg-brand text-white"
        }`}
      >
        {button.label}
      </button>
    </main>
  );
}
