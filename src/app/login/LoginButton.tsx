"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Provider = "kakao" | "google";

const buttonClass =
  "flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-lg font-bold transition active:scale-[0.98] disabled:opacity-60";

export default function LoginButton({ next }: { next: string }) {
  const [busy, setBusy] = useState<Provider | null>(null);
  const [failed, setFailed] = useState(false);

  async function signIn(provider: Provider) {
    setBusy(provider);
    setFailed(false);
    const { error } = await createClient().auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
      },
    });
    if (error) {
      setBusy(null);
      setFailed(true);
    }
  }

  return (
    <>
      <div className="space-y-3">
        <button
          onClick={() => signIn("kakao")}
          disabled={busy !== null}
          className={`${buttonClass} bg-[#FEE500] text-black/85`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-black">
            <path d="M12 3C6.48 3 2 6.48 2 10.77c0 2.76 1.86 5.19 4.66 6.56l-.95 3.5c-.08.31.27.56.54.38l4.17-2.77c.52.07 1.04.1 1.58.1 5.52 0 10-3.48 10-7.77S17.52 3 12 3z" />
          </svg>
          {busy === "kakao" ? "이동 중…" : "카카오 로그인"}
        </button>
        <button onClick={() => signIn("google")} disabled={busy !== null} className={`${buttonClass} bg-white text-ink`}>
          {busy === "google" ? "이동 중…" : "Google 계정으로 로그인"}
        </button>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-center text-sm text-red-300">
          로그인을 시작할 수 없습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </>
  );
}
