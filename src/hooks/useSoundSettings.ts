"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SoundSettings } from "@/lib/types";

const POLL_MS = 5000;
const DEFAULT: SoundSettings = { volume: 70, muted: false, bgm_off: false };

const pick = (row: SoundSettings): SoundSettings => ({ volume: row.volume, muted: row.muted, bgm_off: row.bgm_off });
const same = (a: SoundSettings, b: SoundSettings) =>
  a.volume === b.volume && a.muted === b.muted && a.bgm_off === b.bgm_off;

/** 사회자가 정한 사운드 설정을 Realtime으로 따라간다. 연결이 끊겨도 주기적으로 다시 읽는다. */
export function useSoundSettings() {
  const [settings, setSettings] = useState(DEFAULT);

  const apply = useCallback((next: SoundSettings) => setSettings((prev) => (same(prev, next) ? prev : next)), []);

  const reload = useCallback(async () => {
    const { data } = await createClient()
      .from("sound_settings")
      .select("volume, muted, bgm_off")
      .maybeSingle<SoundSettings>();
    if (data) apply(pick(data));
  }, [apply]);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const channel = supabase
      .channel(`sound:${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "sound_settings" }, (payload) => {
        if (payload.eventType !== "DELETE") apply(pick(payload.new as SoundSettings));
      });

    void supabase.realtime.setAuth().then(() => {
      if (active) channel.subscribe((status) => status === "SUBSCRIBED" && void reload());
    });
    const poll = setInterval(reload, POLL_MS);

    return () => {
      active = false;
      clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [apply, reload]);

  return { settings, reload };
}
