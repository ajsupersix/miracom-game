"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TeamGameScore } from "@/lib/types";

const POLL_MS = 10000;

/** 공개한 게임의 팀별 획득 점수. 상태가 바뀔 때와 주기적으로 다시 읽는다. */
export function useTeamGameScores(version: number) {
  const [scores, setScores] = useState<TeamGameScore[] | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error } = await createClient().rpc("get_team_game_scores");
      // 0008 마이그레이션 전에는 표 없이 합계만 보여 준다.
      if (active && !error && data) setScores(data as TeamGameScore[]);
    };
    void load();
    const poll = setInterval(load, POLL_MS);
    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [version]);

  return scores;
}
