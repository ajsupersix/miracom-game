"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { EventState } from "@/lib/types";

const POLL_MS = 3000;

/** 행사 상태를 Realtime으로 따라간다. 연결이 끊겨도 주기적으로 다시 읽는다. */
export function useEventState(initial: EventState) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    const { data, error } = await createClient().rpc("get_event_state").single<EventState>();
    setError(Boolean(error));
    // 늦게 도착한 이전 응답은 버린다.
    if (data) setState((prev) => (data.version >= prev.version ? data : prev));
  }, []);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const channel = supabase
      .channel(`event:${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "event_state" }, () => void reload());

    void supabase.realtime.setAuth().then(() => {
      if (active) channel.subscribe((status) => status === "SUBSCRIBED" && void reload());
    });
    const poll = setInterval(reload, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [reload]);

  return { state, error, reload };
}
