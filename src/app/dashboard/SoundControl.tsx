"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useSoundSettings } from "@/hooks/useSoundSettings";
import { isSoundReady, setSettings, silenceAll, subscribeSound, unlock } from "@/lib/sound";

/** 자동재생 제한 때문에 한 번은 눌러야 한다. 누른 뒤에는 사회자 설정을 반영하고 상태만 작게 보여 준다. */
export default function SoundControl() {
  const { settings } = useSoundSettings();
  const ready = useSyncExternalStore(subscribeSound, isSoundReady, () => false);

  useEffect(() => setSettings(settings), [settings]);
  useEffect(() => silenceAll, []);

  if (!ready) {
    return (
      <button
        type="button"
        onClick={() => void unlock().catch(() => undefined)}
        className="rounded-full border-[0.4cqh] border-gold px-[2.5cqh] py-[0.8cqh] text-[2.8cqh] font-bold text-gold transition hover:bg-gold hover:text-ink"
      >
        🔊 사운드 켜기
      </button>
    );
  }
  return (
    <p role="status" className="text-[2.2cqh] text-white/65">
      {settings.muted ? "🔇 음소거" : `🔊 ${settings.volume}%${settings.bgm_off ? " · BGM 끔" : ""}`}
    </p>
  );
}
