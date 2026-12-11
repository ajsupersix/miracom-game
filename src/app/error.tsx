"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  // 서버 오류의 상세는 Vercel 로그에 digest로 남아 있다. 화면의 코드로 찾아볼 수 있다.
  useEffect(() => console.error(error), [error]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <p className="text-xl font-bold">화면을 불러오지 못했습니다.</p>
      <p className="text-white/70">연결이 불안정할 수 있습니다. 잠시 뒤 다시 시도해 주세요.</p>
      <button onClick={() => retry()} className="rounded-2xl bg-brand px-8 py-4 font-bold transition active:scale-96">
        다시 시도
      </button>
      {error.digest && <p className="text-sm text-white/65">오류 코드 {error.digest}</p>}
    </main>
  );
}
