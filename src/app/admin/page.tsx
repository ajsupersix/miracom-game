import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import { TeamsProvider } from "@/components/TeamsProvider";
import { requireProfile } from "@/lib/auth";
import { loadTeams } from "@/lib/load-teams";
import type { Game, Participant, TeamUser } from "@/lib/types";
import ResetPanel from "./ResetPanel";
import TeamPanel, { type TeamEmail } from "./TeamPanel";

export default async function AdminPage() {
  const { supabase, displayName } = await requireProfile("/admin");
  const admin = await supabase.rpc("is_admin");
  if (admin.error) throw new Error(admin.error.message);
  if (admin.data !== true) notFound();

  const [games, users, emails, teams] = await Promise.all([
    supabase.from("games").select("*").eq("mode", "individual").order("sort_order").returns<Game[]>(),
    supabase.rpc("admin_users"),
    supabase.rpc("admin_team_emails"),
    loadTeams(supabase),
  ]);
  const error = games.error ?? users.error ?? emails.error;
  if (error) throw new Error(error.message);

  const sections = await Promise.all(
    games.data!.map(async (game) => {
      const { data, error } = await supabase.rpc("admin_participants", { p_game_id: game.id });
      if (error) throw new Error(error.message);
      return { game, participants: data as Participant[] };
    }),
  );

  return (
    <>
      <Header displayName={displayName} />
      <main className="mx-auto max-w-xl space-y-10 px-4 py-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">관리자</h1>
          <Link href="/host" className="font-bold text-gold underline underline-offset-4">
            사회자 화면
          </Link>
        </div>
        <TeamsProvider initial={teams}>
          <TeamPanel users={users.data as TeamUser[]} emails={emails.data as TeamEmail[]} />
        </TeamsProvider>
        {sections.map(({ game, participants }) => (
          <ResetPanel key={game.id} game={game} participants={participants} />
        ))}
      </main>
    </>
  );
}
