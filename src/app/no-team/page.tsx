import Link from "next/link";
import { redirect } from "next/navigation";
import Logo from "@/components/Logo";
import { requireProfile } from "@/lib/auth";
import WaitForTeam from "./WaitForTeam";

export default async function NoTeamPage() {
  const { supabase, displayName } = await requireProfile("/");
  const [team, admin, claims] = await Promise.all([
    supabase.rpc("my_team"),
    supabase.rpc("is_admin"),
    supabase.auth.getClaims(),
  ]);
  if (team.error) throw new Error(team.error.message);
  if (team.data) redirect("/");
  const email = claims.data?.claims.email;

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <Logo className="h-5 w-auto" />
      <h1 className="text-2xl font-bold">관리자에게 문의하세요</h1>
      <p className="text-white/70">
        아직 팀이 배정되지 않았습니다.
        <br />
        배정되면 이 화면이 자동으로 넘어갑니다.
      </p>
      <p className="rounded-2xl bg-white/10 px-4 py-3">
        <strong>{displayName}</strong>
        {email && <span className="block break-all text-sm text-white/60">{email}</span>}
      </p>
      <WaitForTeam />
      {admin.data === true && (
        <nav className="flex gap-5 font-bold text-gold underline underline-offset-4">
          <Link href="/admin">관리자</Link>
          <Link href="/host">사회자</Link>
          <Link href="/dashboard">대시보드</Link>
        </nav>
      )}
      <form action="/auth/signout" method="post">
        <button className="text-sm text-white/50 underline">로그아웃</button>
      </form>
    </main>
  );
}
