import { notFound } from "next/navigation";
import Header from "@/components/Header";
import { requireProfile } from "@/lib/auth";
import type { Game, Participant } from "@/lib/types";
import ResetPanel from "./ResetPanel";

export default async function AdminPage() {
  const { supabase, displayName } = await requireProfile("/admin");
  const admin = await supabase.rpc("is_admin");
  if (admin.error) throw new Error(admin.error.message);
  if (admin.data !== true) notFound();

  const games = await supabase.from("games").select("*").order("sort_order").returns<Game[]>();
  if (games.error) throw new Error(games.error.message);

  const sections = await Promise.all(
    games.data.map(async (game) => {
      const { data, error } = await supabase.rpc("admin_participants", { p_game_id: game.id });
      if (error) throw new Error(error.message);
      return { game, participants: data as Participant[] };
    }),
  );

  return (
    <>
      <Header displayName={displayName} />
      <main className="mx-auto max-w-xl space-y-10 px-4 py-6">
        <h1 className="text-2xl font-bold">관리자</h1>
        {sections.map(({ game, participants }) => (
          <ResetPanel key={game.id} game={game} participants={participants} />
        ))}
      </main>
    </>
  );
}
