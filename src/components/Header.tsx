import Link from "next/link";
import Logo from "./Logo";

export default function Header({ displayName }: { displayName: string }) {
  return (
    <header className="border-b border-white/10 bg-navy/70 backdrop-blur">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="shrink-0" aria-label="처음 화면">
          <Logo className="h-4 w-auto" />
        </Link>
        <nav className="flex items-center gap-4 text-sm text-white/80">
          <Link href="/">게임</Link>
          <Link href="/leaderboard">리더보드</Link>
          <form action="/auth/signout" method="post">
            <button className="text-white/50" title={`${displayName} 님`}>
              로그아웃
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
