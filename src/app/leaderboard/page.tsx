import Header from "@/components/Header";
import { requireTeamOrAdmin } from "@/lib/auth";
import type { Game } from "@/lib/types";
import LeaderboardView from "./LeaderboardView";

export default async function LeaderboardPage() {
  const { supabase, userId, displayName } = await requireTeamOrAdmin("/leaderboard");
  const { data, error } = await supabase.from("games").select("*").eq("mode", "individual").order("sort_order").returns<Game[]>();
  if (error) throw new Error(error.message);

  return (
    <>
      <Header displayName={displayName} />
      <main className="mx-auto max-w-xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-bold">리더보드</h1>
        <LeaderboardView games={data} userId={userId} />
      </main>
    </>
  );
}
