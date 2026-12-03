"use client";

import { useRef, useState } from "react";
import { useSoundSettings } from "@/hooks/useSoundSettings";
import { createClient } from "@/lib/supabase/client";
import type { SoundSettings } from "@/lib/types";
import { reportError } from "./errors";

const SAVE_DELAY_MS = 250;

/** 대시보드(프로젝터) 사운드 조절. 휴대폰에서는 소리가 나지 않는다. */
export default function SoundPanel() {
  const { settings: remote, reload } = useSoundSettings();
  const [draft, setDraft] = useState<SoundSettings | null>(null);
  const [failed, setFailed] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);
  const shown = draft ?? remote;

  function save(next: SoundSettings, delay = 0) {
    setDraft(next);
    clearTimeout(timer.current);
    const request = ++latest.current;
    timer.current = setTimeout(async () => {
      const { error } = await createClient().rpc("host_set_sound", {
        p_volume: next.volume,
        p_muted: next.muted,
        p_bgm_off: next.bgm_off,
      });
      if (error) setFailed(reportError("host_set_sound", error));
      else {
        setFailed("");
        await reload();
      }
      // 그 사이 다시 조작했다면 최신 조작을 그대로 보여 준다.
      if (request === latest.current) setDraft(null);
    }, delay);
  }

  const toggle = (on: boolean) =>
    `rounded-xl border py-3 font-bold ${on ? "border-gold bg-gold text-ink" : "border-white/20"}`;

  return (
    <section className="space-y-3 border-t border-white/10 pt-6">
      <h2 className="text-2xl font-bold">대시보드 사운드</h2>
      <label className="block">
        <span className="flex justify-between text-sm text-white/70">
          <span>음량</span>
          <span className="tabular-nums">{shown.volume}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={shown.volume}
          onChange={(e) => save({ ...shown, volume: Number(e.target.value) }, SAVE_DELAY_MS)}
          className="mt-2 w-full accent-gold"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <button aria-pressed={shown.muted} className={toggle(shown.muted)} onClick={() => save({ ...shown, muted: !shown.muted })}>
          {shown.muted ? "음소거 중" : "음소거"}
        </button>
        <button
          aria-pressed={shown.bgm_off}
          className={toggle(shown.bgm_off)}
          onClick={() => save({ ...shown, bgm_off: !shown.bgm_off })}
        >
          {shown.bgm_off ? "BGM 꺼짐" : "BGM 끄기"}
        </button>
      </div>
      {failed && (
        <p role="status" className="text-sm text-danger">
          {failed}
        </p>
      )}
      <p className="text-xs text-white/65">
        대시보드 화면에서 &quot;사운드 켜기&quot;를 한 번 눌러야 소리가 납니다. BGM 끄기는 배경음악만 끄고 효과음·북소리는 유지합니다.
      </p>
    </section>
  );
}
