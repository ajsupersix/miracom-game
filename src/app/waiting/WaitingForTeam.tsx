"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useTeams } from "@/components/TeamsProvider";
import { useTrackPresence } from "@/hooks/usePresence";
import { createClient } from "@/lib/supabase/client";

const POLL_MS = 5000;

/**
 * 호스트가 팀을 정하면 새로고침 없이 내 팀 화면으로 넘어간다.
 * 배정이 바뀌면 teams의 갱신 시각이 바뀌어 Realtime으로 알 수 있고(revision), 놓칠 때를 대비해 주기적으로도 확인한다.
 */
export default function WaitingForTeam({ userId, displayName }: { userId: string; displayName: string }) {
  const router = useRouter();
  // 팀이 없어도 호스트 화면에 "접속 중"으로 보이게 한다.
  useTrackPresence(userId);
  const { revision } = useTeams();

  useEffect(() => {
    let active = true;
    const check = async () => {
      const { data } = await createClient().rpc("my_team");
      if (active && data) router.replace("/");
    };
    void check();
    const poll = setInterval(check, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [revision, router]);

  return (
    <div className="space-y-4" aria-live="polite">
      <p className="text-white/70">{displayName} 님</p>
      <h1 className="text-2xl font-bold leading-snug">
        팀 배정을 기다리고 있어요.
        <br />
        <span className="soft-glow mt-3 inline-block rounded-2xl border border-gold/30 px-4 py-2 text-lg font-normal text-white/90">
          곧 호스트가 팀을 정해 드릴게요 <span className="sparkle inline-block">🙌</span>
        </span>
      </h1>
      <p className="text-sm text-white/65">이 화면을 열어 두면 팀이 정해지는 대로 자동으로 넘어갑니다.</p>
    </div>
  );
}
