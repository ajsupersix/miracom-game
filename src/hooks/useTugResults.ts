"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TugResults } from "@/lib/types";

/** 줄다리기 판별 결과와 공개된 승리 팀. 진행 중에는 자주, 아니면 드물게 다시 읽는다. */
export function useTugResults(gameId: string, { pollMs = 10000, refreshKey = 0 } = {}) {
  const [results, setResults] = useState<TugResults | null>(null);

  useEffect(() => {
    let active = true;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const { data, error } = await createClient().rpc("get_tug_results", { p_game_id: gameId });
      if (active && request === latest && !error && data) setResults(data as TugResults);
    };
    void load();
    const poll = setInterval(load, pollMs);
    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [gameId, pollMs, refreshKey]);

  return results;
}
