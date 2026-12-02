"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { RelaySummary } from "@/lib/types";

/** 팀별 정답 수와 판정이 끝난 라운드 목록. 제시어는 판정이 끝난 라운드만 포함된다. */
export function useRelaySummary({ pollMs = 10000, refreshKey = "" }: { pollMs?: number; refreshKey?: string | number } = {}) {
  const [summary, setSummary] = useState<RelaySummary | null>(null);

  useEffect(() => {
    let active = true;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const { data, error } = await createClient().rpc("get_rr_summary");
      if (active && request === latest && !error && data) setSummary(data as RelaySummary);
    };
    void load();
    const poll = setInterval(load, pollMs);
    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [pollMs, refreshKey]);

  return summary;
}
