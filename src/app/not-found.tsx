import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <p className="text-xl font-bold">페이지를 찾을 수 없습니다.</p>
      <Link href="/" className="rounded-2xl bg-brand px-8 py-4 font-bold">
        처음으로
      </Link>
    </main>
  );
}
