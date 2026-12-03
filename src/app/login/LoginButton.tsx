"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Provider = "kakao" | "google";

const buttonClass =
  "btn w-full py-4 text-lg disabled:opacity-60";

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
          {/* Google 로그인 버튼 지침의 공식 "G" 로고 */}
          <svg viewBox="0 0 48 48" aria-hidden="true" className="size-5">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          {busy === "google" ? "이동 중…" : "Google 계정으로 로그인"}
        </button>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-center text-sm text-danger">
          로그인을 시작할 수 없습니다. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </>
  );
}
