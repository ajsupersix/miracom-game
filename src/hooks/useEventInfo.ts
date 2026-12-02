"use client";

import { useEffect, useState } from "react";
import { EVENT_INFO_COLUMNS, pickEventInfo, sameEventInfo, type EventInfo } from "@/lib/event-info";
import { createClient } from "@/lib/supabase/client";

const POLL_MS = 10000;

/** 환영 메시지와 행사 정보를 Realtime으로 따라간다. 연결이 끊겨도 주기적으로 다시 읽는다. */
export function useEventInfo(initial: EventInfo) {
  const [info, setInfo] = useState(initial);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const apply = (next: EventInfo) => active && setInfo((prev) => (sameEventInfo(prev, next) ? prev : next));
    const load = async () => {
      const { data } = await supabase.from("event_info").select(EVENT_INFO_COLUMNS).maybeSingle<EventInfo>();
      if (data) apply(pickEventInfo(data));
    };

    const channel = supabase
      .channel(`event-info:${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "event_info" }, (payload) => {
        if (payload.eventType !== "DELETE") apply(pickEventInfo(payload.new as EventInfo));
      });
    void supabase.realtime.setAuth().then(() => {
      if (active) channel.subscribe((status) => status === "SUBSCRIBED" && void load());
    });
    const poll = setInterval(load, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, []);

  return info;
}
