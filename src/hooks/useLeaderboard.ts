"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { LeaderboardRow } from "@/lib/types";

const POLL_MS = 15000;

/** 순위 조회 + Realtime 자동 갱신. 연결이 끊겨도 주기적으로 다시 읽는다. */
export function useLeaderboard(gameId: string) {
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
      const { data, error } = await supabase.rpc("get_leaderboard", { p_game_id: gameId });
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
    const poll = setInterval(load, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearTimeout(debounce);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [gameId]);

  const current = state.gameId === gameId;
  return { rows: current ? state.rows : null, error: current && state.error };
}
