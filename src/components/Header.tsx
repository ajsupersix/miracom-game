import Link from "next/link";
import Logo from "./Logo";

export default function Header({ displayName }: { displayName: string }) {
  return (
    <header className="border-b border-white/10 bg-navy/70 backdrop-blur">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-1">
        <Link href="/" className="shrink-0" aria-label="처음 화면">
          <Logo className="h-4 w-auto" />
        </Link>
        <nav className="-mr-3 flex items-center text-sm text-white/80">
          <Link href="/" className="inline-flex min-h-12 items-center px-3">
            게임
          </Link>
          <Link href="/leaderboard" className="inline-flex min-h-12 items-center px-3">
            리더보드
          </Link>
          <form action="/auth/signout" method="post">
            <button className="inline-flex min-h-12 items-center px-3 text-white/65" title={`${displayName} 님`}>
              로그아웃
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
