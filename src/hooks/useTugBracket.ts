"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TugBracket } from "@/lib/types";

/** 줄다리기 토너먼트 대진표. 경기 결과·대진이 바뀌면 이벤트 상태의 version이 올라가므로 그때 다시 읽는다. */
export function useTugBracket(version: number, { pollMs = 10000 } = {}) {
  const [bracket, setBracket] = useState<TugBracket | null>(null);

  useEffect(() => {
    let active = true;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const { data, error } = await createClient().rpc("get_tug_bracket");
      if (active && request === latest && !error && data) setBracket(data as TugBracket);
    };
    void load();
    const poll = setInterval(load, pollMs);
    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [version, pollMs]);

  return bracket;
}
