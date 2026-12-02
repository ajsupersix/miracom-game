"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { LeaderboardRow } from "@/lib/types";

const POLL_MS = 15000;

type Options = {
  /** 진행 중인 게임은 더 자주 읽는다. (줄다리기 탭 수는 Realtime 변경 알림이 없다.) */
  pollMs?: number;
  /** 값이 바뀌면 바로 다시 읽는다. (행사 상태 version) */
  refreshKey?: number;
};

/** 순위 조회 + Realtime 자동 갱신. 연결이 끊겨도 주기적으로 다시 읽는다. */
export function useLeaderboard(gameId: string, { pollMs = POLL_MS, refreshKey = 0 }: Options = {}) {
  const [state, setState] = useState<{ gameId: string; rows: LeaderboardRow[] | null; error: boolean }>({
    gameId,
    rows: null,
    error: false,
  });

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let latest = 0;
    let debounce: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      const request = ++latest;
      let { data, error } = await supabase.rpc("get_game_ranking", { p_game_id: gameId });
      // 0008 마이그레이션 전에는 예전 함수로 읽는다. (팀 표시만 없다.)
      if (error) ({ data, error } = await supabase.rpc("get_leaderboard", { p_game_id: gameId }));
      if (!active || request !== latest) return; // 늦게 도착한 이전 응답은 버린다.
      setState((prev) => ({
        gameId,
        // 실패하면 마지막으로 받은 순위를 유지한다.
        rows: error ? (prev.gameId === gameId ? prev.rows : null) : (data as LeaderboardRow[]),
        error: Boolean(error),
      }));
    };

    const channel = supabase.channel(`scores:${gameId}:${crypto.randomUUID()}`).on(
      "postgres_changes",
      { event: "*", schema: "public", table: "scores", filter: `game_id=eq.${gameId}` },
      () => {
        clearTimeout(debounce);
        debounce = setTimeout(load, 300);
      },
    );

    void load();
    void supabase.realtime.setAuth().then(() => {
      if (active) channel.subscribe((status) => status === "SUBSCRIBED" && void load());
    });
    const poll = setInterval(load, pollMs);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearTimeout(debounce);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [gameId, pollMs, refreshKey]);

  const current = state.gameId === gameId;
  return { rows: current ? state.rows : null, error: current && state.error };
}
