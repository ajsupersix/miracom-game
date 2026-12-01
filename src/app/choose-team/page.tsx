import Link from "next/link";
import { redirect } from "next/navigation";
import Logo from "@/components/Logo";
import { TeamsProvider } from "@/components/TeamsProvider";
import { requireProfile } from "@/lib/auth";
import { loadTeams } from "@/lib/load-teams";
import ChooseTeam from "./ChooseTeam";

export default async function ChooseTeamPage() {
  const { supabase, displayName } = await requireProfile("/");
  const [team, admin, teams] = await Promise.all([
    supabase.rpc("my_team"),
    supabase.rpc("is_admin"),
    loadTeams(supabase),
  ]);
  if (team.error) throw new Error(team.error.message);
  if (team.data) redirect("/");

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <Logo className="h-5 w-auto" />
      <div>
        <h1 className="text-2xl font-bold">팀 선택</h1>
        <p className="mt-2 text-white/70">
          {displayName} 님, 참가할 팀을 골라 주세요.
          <br />
          <strong className="text-gold">확정하면 바꿀 수 없습니다.</strong>
        </p>
      </div>
      <TeamsProvider initial={teams}>
        <ChooseTeam />
      </TeamsProvider>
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
