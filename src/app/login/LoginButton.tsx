"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginButton({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setBusy(true);
    setFailed(false);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setBusy(false);
      setFailed(true);
    }
  }

  return (
    <>
      <button
        onClick={signIn}
        disabled={busy}
        className="w-full rounded-2xl bg-white py-4 text-lg font-bold text-ink transition active:scale-[0.98] disabled:opacity-60"
      >
        {busy ? "이동 중…" : "Google 계정으로 로그인"}
      </button>
      {failed && (
        <p role="alert" className="mt-2 text-center text-sm text-red-300">
          로그인을 시작할 수 없습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </>
  );
}
