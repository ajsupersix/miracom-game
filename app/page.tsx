"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import {
  CheckCircle2,
  Flame,
  Loader2,
  RotateCcw,
  Sparkles,
  Trophy,
  User,
  Zap,
  AlertCircle,
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

type GamePhase = "entry" | "ready" | "playing" | "finished";
type SaveStatus = "idle" | "saving" | "saved" | "error";

const GAME_DURATION_MS = 10_000;
const GAME_TYPE = "tap_battle";

interface FloatingPop {
  id: number;
  x: number;
  y: number;
}

function getTierInfo(score: number) {
  if (score >= 120) {
    return {
      title: "전설의 신의 손가락",
      badge: "GOD TIER",
      color: "text-amber-300",
    };
  }
  if (score >= 95) {
    return {
      title: "광속 연타 마스터",
      badge: "MASTER",
      color: "text-cyan-300",
    };
  }
  if (score >= 70) {
    return {
      title: "불꽃 클릭커",
      badge: "PRO",
      color: "text-rose-300",
    };
  }
  if (score >= 45) {
    return {
      title: "열정 가득 도전자",
      badge: "CHALLENGER",
      color: "text-emerald-300",
    };
  }
  return {
    title: "워밍업 완료!",
    badge: "ROOKIE",
    color: "text-indigo-300",
  };
}

export default function TapBattlePage() {
  const [playerName, setPlayerName] = useState("");
  const [nameError, setNameError] = useState("");
  const [phase, setPhase] = useState<GamePhase>("entry");
  const [score, setScore] = useState(0);
  const [timeLeftMs, setTimeLeftMs] = useState(GAME_DURATION_MS);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState("");
  const [isPressed, setIsPressed] = useState(false);
  const [pops, setPops] = useState<FloatingPop[]>([]);

  const scoreRef = useRef(0);
  const endTimeRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const finishedRef = useRef(false);
  const popIdRef = useRef(0);

  const fireCelebrationConfetti = useCallback(() => {
    const colors = ["#fbbf24", "#38bdf8", "#f43f5e", "#a855f7", "#34d399"];
    confetti({
      particleCount: 80,
      spread: 75,
      origin: { y: 0.6 },
      colors,
    });
    setTimeout(() => {
      confetti({
        particleCount: 45,
        angle: 60,
        spread: 55,
        origin: { x: 0, y: 0.65 },
        colors,
      });
      confetti({
        particleCount: 45,
        angle: 120,
        spread: 55,
        origin: { x: 1, y: 0.65 },
        colors,
      });
    }, 180);
  }, []);

  const saveScoreToSupabase = useCallback(
    async (finalName: string, finalScore: number) => {
      if (!isSupabaseConfigured) {
        setSaveStatus("error");
        setSaveError(
          "Supabase 환경 변수(.env.local)가 설정되지 않았습니다."
        );
        return;
      }

      setSaveStatus("saving");
      setSaveError("");

      try {
        const { error } = await supabase.from("scores").insert([
          {
            player_name: finalName,
            game_type: GAME_TYPE,
            score: finalScore,
          },
        ]);

        if (error) {
          throw error;
        }
        setSaveStatus("saved");
      } catch (err) {
        console.error("Failed to save score:", err);
        setSaveStatus("error");
        setSaveError(
          err instanceof Error
            ? err.message
            : "점수 저장 중 오류가 발생했습니다."
        );
      }
    },
    []
  );

  const finishGame = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    setTimeLeftMs(0);
    setPhase("finished");
    setIsPressed(false);
    fireCelebrationConfetti();
    void saveScoreToSupabase(playerName.trim(), scoreRef.current);
  }, [fireCelebrationConfetti, playerName, saveScoreToSupabase]);

  const startCountdownLoop = useCallback(() => {
    const tick = () => {
      if (endTimeRef.current === null) return;
      const remaining = Math.max(0, endTimeRef.current - performance.now());
      setTimeLeftMs(remaining);

      if (remaining <= 0) {
        finishGame();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [finishGame]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleEnterGame = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setNameError("본명을 입력해 주세요.");
      return;
    }
    if (trimmed.length > 20) {
      setNameError("이름은 20자 이내로 입력해 주세요.");
      return;
    }
    setNameError("");
    setPlayerName(trimmed);
    scoreRef.current = 0;
    setScore(0);
    setTimeLeftMs(GAME_DURATION_MS);
    setSaveStatus("idle");
    setSaveError("");
    finishedRef.current = false;
    setPhase("ready");
  };

  const spawnPop = (clientX?: number, clientY?: number, rect?: DOMRect) => {
    const id = ++popIdRef.current;
    const x =
      clientX !== undefined && rect
        ? clientX - rect.left
        : (rect?.width ?? 200) / 2 + (Math.random() * 60 - 30);
    const y =
      clientY !== undefined && rect
        ? clientY - rect.top
        : (rect?.height ?? 200) / 2 + (Math.random() * 40 - 20);

    setPops((prev) => [...prev.slice(-10), { id, x, y }]);
    setTimeout(() => {
      setPops((prev) => prev.filter((item) => item.id !== id));
    }, 450);
  };

  const handleTap = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (phase !== "ready" && phase !== "playing") return;

    if (phase === "ready") {
      finishedRef.current = false;
      endTimeRef.current = performance.now() + GAME_DURATION_MS;
      setPhase("playing");
      startCountdownLoop();
    }

    if (endTimeRef.current !== null && performance.now() >= endTimeRef.current) {
      finishGame();
      return;
    }

    scoreRef.current += 1;
    setScore(scoreRef.current);
    setIsPressed(true);

    const rect = e.currentTarget.getBoundingClientRect();
    spawnPop(e.clientX, e.clientY, rect);
  };

  const handleRetry = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    scoreRef.current = 0;
    endTimeRef.current = null;
    finishedRef.current = false;
    setScore(0);
    setTimeLeftMs(GAME_DURATION_MS);
    setSaveStatus("idle");
    setSaveError("");
    setPops([]);
    setPhase("ready");
  };

  const handleChangeName = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    scoreRef.current = 0;
    endTimeRef.current = null;
    finishedRef.current = false;
    setScore(0);
    setTimeLeftMs(GAME_DURATION_MS);
    setSaveStatus("idle");
    setSaveError("");
    setPops([]);
    setPhase("entry");
  };

  const progressPercent = (timeLeftMs / GAME_DURATION_MS) * 100;
  const secondsDisplay = (timeLeftMs / 1000).toFixed(2);
  const isUrgent = phase === "playing" && timeLeftMs <= 3000;
  const elapsedSec = Math.max(0.1, (GAME_DURATION_MS - timeLeftMs) / 1000);
  const cps = phase === "ready" ? "0.0" : (score / elapsedSec).toFixed(1);
  const tier = getTierInfo(score);

  return (
    <div className="min-h-dvh w-full bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-950 text-white flex flex-col items-center justify-between px-4 py-5 select-none overflow-hidden">
      {/* Top Header */}
      <header className="w-full max-w-md flex items-center justify-between">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-semibold tracking-wide text-amber-300">
          <Sparkles className="w-3.5 h-3.5" />
          <span>MIRACOM People팀 송년회</span>
        </div>
        <Link
          href="/leaderboard"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1 text-xs font-medium text-slate-200 transition"
        >
          <Trophy className="w-3.5 h-3.5 text-amber-400" />
          <span>리더보드</span>
        </Link>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-md flex-1 flex flex-col items-center justify-center py-4">
        {phase === "entry" && (
          <div className="w-full rounded-3xl bg-white/[0.06] backdrop-blur-md border border-white/15 p-6 shadow-2xl">
            <div className="text-center mb-6">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-500 shadow-lg shadow-rose-500/30 mb-4">
                <Zap className="w-9 h-9 text-slate-950 fill-slate-950" />
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-amber-300 via-white to-cyan-300 bg-clip-text text-transparent">
                10초 광클 배틀
              </h1>
              <p className="mt-2 text-sm text-slate-300">
                10초 동안 버튼을 미친 듯이 연타해
                <br />
                People팀 최고의 광클왕에 도전하세요!
              </p>
            </div>

            <form onSubmit={handleEnterGame} className="space-y-4">
              <div>
                <label
                  htmlFor="player-name"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2"
                >
                  참가자 본명
                </label>
                <div className="relative">
                  <User className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="player-name"
                    type="text"
                    value={playerName}
                    onChange={(e) => {
                      setPlayerName(e.target.value);
                      if (nameError) setNameError("");
                    }}
                    placeholder="본명을 입력하세요 (예: 홍길동)"
                    autoComplete="name"
                    maxLength={20}
                    className="w-full rounded-2xl bg-slate-900/80 border border-white/20 pl-11 pr-4 py-3.5 text-base font-medium text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent"
                  />
                </div>
                {nameError && (
                  <p className="mt-2 text-xs font-medium text-rose-400">
                    {nameError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="w-full rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 hover:brightness-110 active:scale-[0.98] py-4 text-lg font-extrabold text-slate-950 shadow-lg shadow-orange-500/30 transition cursor-pointer"
              >
                배틀 입장하기 🔥
              </button>
            </form>

            {!isSupabaseConfigured && (
              <div className="mt-4 rounded-xl bg-amber-500/15 border border-amber-400/30 p-3 text-xs text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  .env.local에 Supabase URL과 Key가 설정되어 있지 않아 게임 후
                  점수 저장이 제한될 수 있습니다.
                </span>
              </div>
            )}
          </div>
        )}

        {(phase === "ready" || phase === "playing") && (
          <div className="w-full flex flex-col items-center gap-5">
            {/* Player & Timer Card */}
            <div className="w-full rounded-3xl bg-white/[0.06] border border-white/15 p-5 shadow-xl">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-indigo-500/30 text-indigo-200 text-xs font-bold">
                    <User className="w-4 h-4" />
                  </span>
                  <span className="font-bold text-base text-white">
                    {playerName}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-300 bg-white/10 px-2.5 py-1 rounded-full">
                  초당 {cps}회
                </div>
              </div>

              <div className="flex items-baseline justify-between mb-2">
                <span className="text-xs font-medium text-slate-400">
                  남은 시간
                </span>
                <span
                  className={`font-mono text-3xl font-black tabular-nums transition-colors ${
                    isUrgent ? "text-rose-400 animate-pulse" : "text-cyan-300"
                  }`}
                >
                  {secondsDisplay}
                  <span className="text-base font-bold ml-0.5">초</span>
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-3 rounded-full bg-slate-900 overflow-hidden border border-white/10">
                <div
                  className={`h-full rounded-full transition-[width] duration-75 ${
                    isUrgent
                      ? "bg-gradient-to-r from-rose-500 to-amber-400"
                      : "bg-gradient-to-r from-cyan-400 via-indigo-400 to-amber-400"
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Current Score */}
              <div className="mt-4 text-center">
                <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                  SCORE
                </div>
                <div className="font-mono text-6xl font-black tabular-nums tracking-tight text-white drop-shadow-[0_0_20px_rgba(251,191,36,0.35)]">
                  {score}
                </div>
              </div>
            </div>

            {/* Giant Rapid Tap Button */}
            <div className="relative w-full flex items-center justify-center py-2">
              <button
                type="button"
                onPointerDown={handleTap}
                onPointerUp={() => setIsPressed(false)}
                onPointerCancel={() => setIsPressed(false)}
                onPointerLeave={() => setIsPressed(false)}
                style={{ touchAction: "manipulation" }}
                className={`relative w-64 h-64 sm:w-72 sm:h-72 rounded-full flex flex-col items-center justify-center border-4 shadow-2xl transition-transform duration-75 cursor-pointer select-none overflow-hidden ${
                  isPressed ? "scale-95" : "scale-100"
                } ${
                  isUrgent
                    ? "bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 border-amber-200 shadow-rose-500/50"
                    : "bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 border-amber-200/80 shadow-orange-500/40"
                }`}
              >
                <Flame className="w-14 h-14 text-white drop-shadow mb-1" />
                <span className="text-3xl font-black tracking-tight text-white drop-shadow">
                  {phase === "ready" ? "TAP TO START!" : "광클!!"}
                </span>
                <span className="mt-1 text-xs font-bold text-white/90 bg-black/20 px-3 py-1 rounded-full">
                  {phase === "ready"
                    ? "첫 터치와 동시에 10초 시작"
                    : "손가락을 멈추지 마세요!"}
                </span>

                {/* Floating +1 Pops */}
                {pops.map((pop) => (
                  <span
                    key={pop.id}
                    style={{ left: pop.x, top: pop.y }}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-2xl font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)] animate-ping"
                  >
                    +1
                  </span>
                ))}
              </button>
            </div>
          </div>
        )}

        {phase === "finished" && (
          <div className="w-full rounded-3xl bg-white/[0.07] backdrop-blur-md border border-white/15 p-6 shadow-2xl text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 px-3 py-1 text-xs font-extrabold tracking-wider text-amber-300 mb-3">
              <Trophy className="w-3.5 h-3.5" />
              <span>{tier.badge}</span>
            </div>

            <h2 className="text-xl font-bold text-slate-200">
              {playerName}님의 최종 기록
            </h2>

            <div className="my-4">
              <span className="font-mono text-7xl font-black tabular-nums bg-gradient-to-b from-amber-200 via-amber-400 to-orange-500 bg-clip-text text-transparent">
                {score}
              </span>
              <span className="ml-1 text-2xl font-extrabold text-amber-300">
                회
              </span>
            </div>

            <p className={`text-base font-bold ${tier.color}`}>{tier.title}</p>
            <p className="mt-1 text-xs text-slate-400">
              평균 초당 {(score / 10).toFixed(1)}회 클릭
            </p>

            {/* Save Status Banner */}
            <div className="mt-5 rounded-2xl bg-slate-900/70 border border-white/10 p-3.5 text-sm">
              {saveStatus === "saving" && (
                <div className="flex items-center justify-center gap-2 text-cyan-300 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>리더보드에 점수 등록 중...</span>
                </div>
              )}
              {saveStatus === "saved" && (
                <div className="flex items-center justify-center gap-2 text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>실시간 리더보드에 자동 등록되었습니다!</span>
                </div>
              )}
              {saveStatus === "error" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-center gap-1.5 text-rose-400 font-semibold">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>점수 등록 실패</span>
                  </div>
                  <p className="text-xs text-slate-400 break-words">
                    {saveError}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void saveScoreToSupabase(playerName.trim(), score)
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 px-3 py-1.5 text-xs font-semibold text-rose-200 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>다시 저장 시도</span>
                  </button>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={handleRetry}
                className="w-full rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 hover:brightness-110 active:scale-[0.98] py-3.5 text-base font-extrabold text-slate-950 shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" />
                <span>한 번 더 도전하기</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleChangeName}
                  className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 py-3 text-sm font-semibold text-slate-200 transition cursor-pointer"
                >
                  이름 변경
                </button>
                <Link
                  href="/leaderboard"
                  className="rounded-2xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/30 py-3 text-sm font-semibold text-indigo-100 flex items-center justify-center gap-1.5 transition"
                >
                  <Trophy className="w-4 h-4 text-amber-300" />
                  <span>순위 보기</span>
                </Link>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="w-full max-w-md text-center text-[11px] text-slate-500">
        MIRACOM I&amp;C · People Team Year-End Party
      </footer>
    </div>
  );
}
