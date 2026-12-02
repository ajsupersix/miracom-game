"use client";

import { useEffect, useRef } from "react";
import {
  playBgm,
  playSfx,
  setBeatFast,
  setCrowd,
  setRoll,
  startBeat,
  stopBeat,
  type BgmKey,
} from "@/lib/sound";
import { teamValue, type TugStep } from "@/lib/tug";
import type { EventState, Game, LeaderboardRow, Team, TugState } from "@/lib/types";

/** 최종 결과 화면에서 드럼롤을 들려주는 시간 */
const FINAL_ROLL_MS = 3500;
/** TugScene이 승리 배너를 띄우는 지연과 맞춘다. */
const WINNER_BANNER_MS = 900;
const FAST_BEAT_MS = 5000;
/** 접전: 두 팀의 차이가 큰 쪽의 10% 이내. 깜빡이지 않도록 13%를 넘어야 해제한다. */
const CLOSE_ON = 0.1;
const CLOSE_OFF = 0.13;

function bgmFor(state: EventState, game?: Game): BgmKey | null {
  if (state.kind === "final") return null;
  if (state.kind === "lobby" || !game || state.phase === "ready") return "bgm-lobby";
  if (game.config.engine === "tug") return null; // 줄다리기는 비트가 대신한다.
  if (game.config.engine === "relay") return state.phase === "live" ? null : state.revealed ? "bgm-lobby" : null; // 진행 중에는 RelayBoard가 맡는다.
  if (state.phase === "live") return "bgm-tense";
  return state.revealed ? "bgm-lobby" : null;
}

/** 스테이지에 맞는 BGM, 결과 발표 드럼롤과 팡파르 */
export function useStageSound(state: EventState, game?: Game) {
  const bgm = bgmFor(state, game);
  useEffect(() => playBgm(bgm), [bgm]);

  const tug = game?.config.engine === "tug";
  const stage = `${state.stage_id}:${state.reset_no}`;
  const isFinal = state.kind === "final";

  // 종료 후 결과를 공개하기 전까지 드럼롤. 공개되는 순간 팡파르. (줄다리기는 TugBoard가 맡는다.)
  const waiting = state.kind === "game" && !tug && state.phase === "ended" && !state.revealed;
  useEffect(() => {
    setRoll(waiting);
    return () => setRoll(false);
  }, [waiting]);

  const before = useRef({ stage, revealed: state.revealed });
  useEffect(() => {
    const prev = before.current;
    before.current = { stage, revealed: state.revealed };
    if (!tug && prev.stage === stage && !prev.revealed && state.revealed) {
      playSfx("fanfare");
      playSfx("applause");
    }
  }, [stage, state.revealed, tug]);

  useEffect(() => {
    if (!isFinal) return;
    setRoll(true);
    const timer = setTimeout(() => {
      setRoll(false);
      playSfx("fanfare");
      playSfx("applause");
    }, FINAL_ROLL_MS);
    return () => {
      clearTimeout(timer);
      setRoll(false);
    };
  }, [isFinal]);
}

/** 7.77을 정확히 맞힌 사람이 새로 나오면 팡파르. 처음 불러온 순위는 울리지 않는다. */
export function useHitSound(rows: LeaderboardRow[] | null, enabled: boolean) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!rows) return;
    const hits = rows.filter((row) => row.rank_value === 0).map((row) => row.user_id);
    if (!seen.current) {
      seen.current = new Set(hits);
      return;
    }
    const fresh = hits.filter((id) => !seen.current!.has(id));
    fresh.forEach((id) => seen.current!.add(id));
    if (enabled && fresh.length > 0) playSfx("fanfare");
  }, [rows, enabled]);
}

/** 줄다리기: 카운트다운 → 호루라기 → 비트(막판 가속·째깍·접전 함성) → 호루라기 → 승리 팡파르 */
export function useTugSound(round: TugState | null, step: TugStep | null, winner: Team | null) {
  const prevStep = useRef<TugStep["step"] | null>(null);
  const lastCount = useRef<number | null>(null);
  const lastSecond = useRef<number | null>(null);
  const close = useRef(false);

  useEffect(() => {
    if (!step) return;
    const prev = prevStep.current;
    prevStep.current = step.step;

    if (step.step === "countdown") {
      if (lastCount.current !== step.count) {
        lastCount.current = step.count;
        playSfx("beep");
      }
    } else if (step.step === "running") {
      if (prev === "countdown") playSfx("whistle");
      startBeat(); // 이미 켜져 있으면 그대로 둔다.
      const fast = step.leftMs <= FAST_BEAT_MS;
      setBeatFast(fast);
      const second = Math.ceil(step.leftMs / 1000);
      if (fast && lastSecond.current !== second) {
        lastSecond.current = second;
        playSfx("tick");
      }
      if (round) {
        const a = teamValue(round.a_taps, round.a_players, round.win_metric);
        const b = teamValue(round.b_taps, round.b_players, round.win_metric);
        const gap = Math.max(a, b) > 0 ? Math.abs(a - b) / Math.max(a, b) : 1;
        close.current = gap <= (close.current ? CLOSE_OFF : CLOSE_ON);
      }
      setCrowd(close.current);
    } else {
      if (prev === "running") playSfx("whistle");
      stopBeat();
      setBeatFast(false);
      setCrowd(false);
      close.current = false;
      lastCount.current = null;
      lastSecond.current = null;
    }
  }, [round, step]);

  useEffect(
    () => () => {
      stopBeat();
      setCrowd(false);
    },
    [],
  );

  // 이미 공개된 화면을 열었을 때는 울리지 않고, 승리 팀이 새로 정해질 때만 울린다.
  const opened = useRef(winner);
  useEffect(() => {
    if (!winner) {
      opened.current = null;
      return;
    }
    if (opened.current) return;
    const timer = setTimeout(() => {
      playSfx("fanfare");
      playSfx("applause");
    }, WINNER_BANNER_MS);
    return () => clearTimeout(timer);
  }, [winner]);
}
