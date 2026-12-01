import type { RealtimeChannel, RealtimeChannelOptions } from "@supabase/supabase-js";
import { createClient } from "./client";

/**
 * 모두가 같은 이름을 써야 하는 채널(접속 현황, 방송)에 참여하고 해제 함수를 돌려준다.
 * Realtime은 같은 이름의 채널을 재사용하므로, 해제 중인 이전 채널이 완전히 닫힌 뒤에 새로 만든다.
 */
export function joinSharedChannel(
  topic: string,
  options: RealtimeChannelOptions,
  subscribe: (channel: RealtimeChannel) => void,
) {
  const supabase = createClient();
  let active = true;
  let channel: RealtimeChannel | undefined;

  void (async () => {
    await supabase.realtime.setAuth();
    const stale = supabase.getChannels().find((c) => c.topic === `realtime:${topic}`);
    if (stale) await supabase.removeChannel(stale);
    if (!active) return;
    channel = supabase.channel(topic, options);
    subscribe(channel);
  })();

  return () => {
    active = false;
    if (channel) void supabase.removeChannel(channel);
  };
}
