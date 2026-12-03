"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { OfflineGame, OfflineScore } from "@/lib/types";

const POLL_MS = 10000;

type Offline = { games: OfflineGame[]; scores: OfflineScore[] };

/**
 * 오프라인 게임(진행 순서)과 확정한 점수. 사회자가 게임이나 점수를 바꾸면 행사 상태 version이 올라가므로 그때 다시 읽는다.
 * 점수를 가린 동안에는 점수와 순위가 null로 온다.
 */
export function useOfflineScores(version: number) {
  const [data, setData] = useState<Offline | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const supabase = createClient();
      const [stages, scores] = await Promise.all([
        supabase
          .from("stages")
          .select("offline_games(id, title, description)")
          .eq("kind", "offline")
          .order("sort_order")
          .returns<{ offline_games: OfflineGame }[]>(),
        supabase.rpc("get_offline_scores"),
      ]);
      if (!active) return;
      // 0020 마이그레이션 전에는 오프라인 게임이 없는 것으로 본다.
      setData({
        games: stages.error ? [] : stages.data.map((s) => s.offline_games),
        scores: scores.error ? [] : (scores.data as OfflineScore[]),
      });
    };
    void load();
    const poll = setInterval(load, POLL_MS);
    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [version]);

  return data;
}
