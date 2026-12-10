"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { joinSharedChannel } from "@/lib/supabase/shared-channel";
import {
  appendPoints,
  FLUSH_MS,
  flattenStrokes,
  inTurnWindow,
  pointCount,
  relayStep,
  SNAPSHOT_MS,
  type RelayStep,
} from "@/lib/relay";
import type { RelayDrawing, RelayState, RelayStroke } from "@/lib/types";
import { useServerOffset } from "./useServerOffset";

/**
 * 현재 라운드 상태와 서버 시각 기준 진행 단계.
 * 서버가 'rr' 채널로 변경을 알리면 바로 다시 읽고, 놓칠 때를 대비해 주기적으로도 읽는다.
 * watch: 대시보드·사회자는 더 자주 읽는다.
 */
export function useRelay({ watch = false, version = 0 }: { watch?: boolean; version?: number } = {}) {
  const offset = useServerOffset();
  const [round, setRound] = useState<RelayState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const { data, error } = await createClient().rpc("rr_state");
    if (error || request !== latest.current) return;
    const next = (data as RelayState | null) ?? null;
    // 늦게 도착한 이전 응답이 새 상태를 덮어쓰지 않게 한다.
    setRound((prev) => (prev && next && prev.round_id === next.round_id && next.version < prev.version ? prev : next));
    setLoaded(true);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const poll = setInterval(load, watch ? 1000 : 3000);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
    };
  }, [load, watch, version]);

  useEffect(
    () =>
      joinSharedChannel("rr", { config: { private: true } }, (channel) => {
        channel
          .on("broadcast", { event: "state" }, () => void load())
          .subscribe((status) => {
            if (status === "SUBSCRIBED") void load();
          });
      }),
    [load],
  );

  const active = !!round && round.status !== "done";
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [active]);

  const serverNow = now + (offset ?? 0);
  const step: RelayStep | null = offset === null ? null : relayStep(round, serverNow);
  return { round, step, serverNow, loaded, reload: load };
}

type Chunk = { sid: string; pts: [number, number][] };
type Outgoing = { seq: number; chunks: Chunk[] };

/**
 * 라운드의 그림. 그리는 사람이 보낸 선을 실시간으로 받고(Broadcast),
 * 처음 들어왔거나 연결이 끊겼다 돌아오면 DB에 저장된 그림으로 채운다.
 * 내 차례에는 draw()로 그리면 화면에 바로 반영하고 300ms마다 묶어 보내며, 2초마다 DB에 스냅샷을 저장한다.
 */
export function useRelayDrawing(round: RelayState | null, serverNow: number) {
  const roundId = round?.round_id ?? null;
  const running = round?.status === "running";
  const status = round?.status;
  const [bySeq, setBySeq] = useState<Record<number, RelayStroke[]>>({});
  const stateRef = useRef({ round, serverNow });
  const strokesRef = useRef(bySeq);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const outbox = useRef<Outgoing | null>(null);
  const dirty = useRef<number | null>(null);
  useEffect(() => {
    stateRef.current = { round, serverNow };
    strokesRef.current = bySeq;
  });

  // 라운드가 바뀌면 이전 그림을 비운다.
  const [seenRound, setSeenRound] = useState(roundId);
  if (seenRound !== roundId) {
    setSeenRound(roundId);
    setBySeq({});
  }

  const loadSaved = useCallback(async () => {
    if (!roundId) return;
    const { data, error } = await createClient().rpc("rr_strokes", { p_round_id: roundId });
    if (error || !data) return;
    setBySeq((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const turn of data as RelayDrawing[]) {
        // 이미 더 많이 받은 차례는 저장본으로 덮어쓰지 않는다.
        if (pointCount(turn.strokes) > pointCount(prev[turn.seq])) {
          next[turn.seq] = turn.strokes;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [roundId]);

  // 저장본: 라운드가 바뀔 때, 상태가 바뀔 때, 그리고 진행 중에는 주기적으로
  useEffect(() => {
    const first = setTimeout(loadSaved, 0);
    const poll = running ? setInterval(loadSaved, 6000) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(poll);
    };
  }, [loadSaved, running, status]);

  // 실시간 받기: 그리는 사람이 보낸 선 조각을 지금 차례의 것만 받아들인다.
  useEffect(() => {
    if (!roundId || !running) return;
    return joinSharedChannel(`rr-draw:${roundId}`, { config: { private: true } }, (channel) => {
      channelRef.current = channel;
      channel
        .on("broadcast", { event: "stroke" }, ({ payload }) => {
          const { seq, chunks } = payload as Outgoing;
          const { round: current, serverNow: at } = stateRef.current;
          if (!inTurnWindow(current?.turns.find((t) => t.seq === seq), at)) return;
          setBySeq((prev) => {
            let strokes = prev[seq] ?? [];
            for (const chunk of chunks) strokes = appendPoints(strokes, chunk.sid, chunk.pts);
            return { ...prev, [seq]: strokes };
          });
        })
        .subscribe((state) => {
          if (state === "SUBSCRIBED") void loadSaved();
        });
    });
  }, [roundId, running, loadSaved]);

  const flush = useCallback(() => {
    const out = outbox.current;
    if (!out || out.chunks.length === 0) return;
    outbox.current = null;
    void channelRef.current?.send({ type: "broadcast", event: "stroke", payload: out });
  }, []);

  const save = useCallback(
    (seq: number) => {
      if (!roundId || dirty.current !== seq) return;
      dirty.current = null;
      void createClient().rpc("rr_save_strokes", {
        p_round_id: roundId,
        p_seq: seq,
        p_strokes: strokesRef.current[seq] ?? [],
      });
    },
    [roundId],
  );

  /** 내 차례에 점을 추가한다. 화면에는 바로 그리고, 전송은 모아서 한다. */
  const draw = useCallback((seq: number, sid: string, pts: [number, number][]) => {
    setBySeq((prev) => ({ ...prev, [seq]: appendPoints(prev[seq] ?? [], sid, pts) }));
    const out = (outbox.current ??= { seq, chunks: [] });
    const last = out.chunks.at(-1);
    if (last?.sid === sid) last.pts.push(...pts);
    else out.chunks.push({ sid, pts: [...pts] });
    dirty.current = seq;
  }, []);

  /** 내가 그리는 차례에만 켠다: 300ms마다 전송, 2초마다 저장, 끝나면 마지막 저장 후 해제 함수를 돌려준다. */
  const startSending = useCallback(
    (seq: number) => {
      const send = setInterval(flush, FLUSH_MS);
      const snapshot = setInterval(() => save(seq), SNAPSHOT_MS);
      return () => {
        clearInterval(send);
        clearInterval(snapshot);
        flush();
        // 마지막 선까지 저장한다. (서버는 차례가 끝난 뒤 3초까지 받는다.)
        setTimeout(() => save(seq), 150);
      };
    },
    [flush, save],
  );

  return { strokes: flattenStrokes(bySeq), draw, startSending };
}
