"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TeamScore } from "@/lib/types";

const POLL_MS = 10000;

/** 팀 누적 점수(게임 점수 + 응원 점수). 상태가 바뀌거나 응원 점수가 바뀔 때와 주기적으로 다시 읽는다. */
export function useTeamScores(version: number, bonusRevision = "") {
  const [scores, setScores] = useState<TeamScore[] | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data } = await createClient().rpc("get_team_scores");
      if (active && data) setScores(data as TeamScore[]);
    };
    void load();
    const poll = setInterval(load, POLL_MS);
    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [version, bonusRevision]);

  return scores;
}
