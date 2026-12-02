"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** 왕복 시간이 가장 짧았던 측정으로 서버 시각과 기기 시각의 차이를 구한다. */
export function useServerOffset() {
  const [offset, setOffset] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      let best = Infinity;
      for (let i = 0; active && i < 5; i++) {
        const sent = Date.now();
        const { data } = await createClient().rpc("server_now");
        const received = Date.now();
        if (active && data && received - sent < best) {
          best = received - sent;
          setOffset(Date.parse(data as string) - (sent + received) / 2);
        }
      }
      // 모두 실패하면 기기 시각을 쓴다.
      if (active) setOffset((value) => value ?? 0);
    })();
    return () => {
      active = false;
    };
  }, []);

  return offset;
}
