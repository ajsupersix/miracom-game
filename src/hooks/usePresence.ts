"use client";

import type { RealtimeChannel, RealtimeChannelOptions } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { joinSharedChannel } from "@/lib/supabase/shared-channel";

const TOPIC = "presence:event";
const RETRY_MS = [2000, 5000, 10000];
const SEEN_MS = 60_000;

/**
 * 접속 현황 채널에 들어가고, 오류·시간 초과·닫힘이면 2·5·10초 간격으로 다시 들어간다.
 * onConnected는 연결될 때 true, 끊길 때 false로 불린다.
 */
function joinWithRetry(
  options: RealtimeChannelOptions,
  setup: (channel: RealtimeChannel) => void,
  onConnected: (ok: boolean) => void,
) {
  let leave = () => {};
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let stopped = false;

  const join = () => {
    const mine = ++generation;
    leave = joinSharedChannel(TOPIC, options, (channel) => {
      setup(channel);
      channel.subscribe((status) => {
        // 일부러 나간 이전 채널의 CLOSED는 무시한다.
        if (stopped || mine !== generation) return;
        if (status === "SUBSCRIBED") {
          tries = 0;
          onConnected(true);
        } else {
          onConnected(false);
          clearTimeout(timer);
          timer = setTimeout(() => {
            leave();
            join();
          }, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]);
        }
      });
    });
  };

  join();
  return () => {
    stopped = true;
    clearTimeout(timer);
    leave();
  };
}

/** 참가자 화면: 접속 중임을 알리고, 마지막 접속 시각을 남긴다. 화면이 다시 보이면 바로 다시 알린다. */
export function useTrackPresence(userId: string) {
  useEffect(() => {
    let channel: RealtimeChannel | undefined;
    const visible = () => document.visibilityState === "visible";
    // 마지막 접속 시각은 호스트 화면의 참고 정보라 실패해도 다시 시도하지 않는다. (다음 주기에 다시 남긴다.)
    const seen = () => {
      if (visible()) void createClient().rpc("touch_seen");
    };

    const stop = joinWithRetry(
      { config: { presence: { key: userId } } },
      (c) => (channel = c),
      (ok) => {
        if (!ok) return;
        void channel?.track({});
        seen();
      },
    );
    const timer = setInterval(seen, SEEN_MS);
    const onVisible = () => {
      if (!visible()) return;
      void channel?.track({});
      seen();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);
}

/**
 * 사회자 화면: 접속 중인 사용자 id 목록과 채널 연결 여부. 같은 사람의 여러 화면은 한 번만 센다.
 * 한 화면에서 한 번만 불러야 한다. 같은 채널을 두 번 열면 먼저 연 쪽이 멈춘다.
 */
export function useOnlineUsers() {
  const [online, setOnline] = useState<string[]>([]);
  const [connected, setConnected] = useState(true);

  useEffect(
    () =>
      joinWithRetry(
        { config: {} },
        (channel) => {
          channel.on("presence", { event: "sync" }, () => setOnline(Object.keys(channel.presenceState())));
        },
        setConnected,
      ),
    [],
  );

  return { online, connected };
}

export type Presence = ReturnType<typeof useOnlineUsers>;
