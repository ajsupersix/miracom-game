"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // 서버 오류의 상세는 Vercel 로그에 digest로 남아 있다. 화면의 코드로 찾아볼 수 있다.
  useEffect(() => console.error(error), [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <p className="text-xl font-bold">화면을 불러오지 못했습니다.</p>
      <button onClick={reset} className="rounded-2xl bg-brand px-8 py-4 font-bold transition active:scale-96">
        다시 시도
      </button>
      {error.digest && <p className="text-sm text-white/65">오류 코드 {error.digest}</p>}
    </main>
  );
}
