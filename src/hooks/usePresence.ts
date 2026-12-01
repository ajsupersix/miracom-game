"use client";

import { useEffect, useState } from "react";
import { joinSharedChannel } from "@/lib/supabase/shared-channel";

const TOPIC = "presence:event";

/** 참가자 화면: 접속 중임을 알린다. */
export function useTrackPresence(userId: string) {
  useEffect(
    () =>
      joinSharedChannel(TOPIC, { config: { presence: { key: userId } } }, (channel) => {
        channel.subscribe((status) => {
          if (status === "SUBSCRIBED") void channel.track({});
        });
      }),
    [userId],
  );
}

/** 사회자 화면: 접속 중인 사용자 id 목록. 같은 사람의 여러 화면은 한 번만 센다. */
export function useOnlineUsers() {
  const [online, setOnline] = useState<string[]>([]);

  useEffect(
    () =>
      joinSharedChannel(TOPIC, { config: {} }, (channel) => {
        channel.on("presence", { event: "sync" }, () => setOnline(Object.keys(channel.presenceState()))).subscribe();
      }),
    [],
  );

  return online;
}
