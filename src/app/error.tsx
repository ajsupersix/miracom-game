"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <p className="text-xl font-bold">화면을 불러오지 못했습니다.</p>
      <button onClick={reset} className="rounded-2xl bg-brand px-8 py-4 font-bold">
        다시 시도
      </button>
    </main>
  );
}
