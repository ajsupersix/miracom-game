import Link from "next/link";
import { redirect } from "next/navigation";
import Logo from "@/components/Logo";
import { TeamsProvider } from "@/components/TeamsProvider";
import { requireProfile } from "@/lib/auth";
import { loadTeams } from "@/lib/load-teams";
import WaitingForTeam from "./WaitingForTeam";

/** 팀이 배정되지 않은 참가자의 대기 화면. 팀은 호스트만 정한다. */
export default async function WaitingPage() {
  const { supabase, userId, displayName } = await requireProfile("/");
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
      <TeamsProvider initial={teams}>
        <WaitingForTeam userId={userId} displayName={displayName} />
      </TeamsProvider>
      {admin.data === true && (
        <nav className="flex gap-5 font-bold text-gold underline underline-offset-4">
          <Link href="/host/teams">팀 배정</Link>
          <Link href="/host">사회자</Link>
          <Link href="/dashboard">대시보드</Link>
        </nav>
      )}
      <form action="/auth/signout" method="post">
        <button className="inline-flex min-h-12 items-center px-4 text-sm text-white/65 underline">로그아웃</button>
      </form>
    </main>
  );
}
