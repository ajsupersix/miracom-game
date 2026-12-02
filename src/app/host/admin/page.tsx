import { requireHost } from "@/lib/host-auth";
import type { Game, Participant } from "@/lib/types";
import AdminTab from "./AdminTab";

/** 관리: 기록 초기화. 행사 중에는 쓰지 않는다. */
export default async function HostAdminPage() {
  const { supabase } = await requireHost("/host/admin");
  const games = await supabase.from("games").select("*").eq("mode", "individual").order("sort_order").returns<Game[]>();
  if (games.error) throw new Error(games.error.message);
  const sections = await Promise.all(
    games.data!.map(async (game) => {
      const { data, error } = await supabase.rpc("admin_participants", { p_game_id: game.id });
      if (error) throw new Error(error.message);
      return { game, participants: data as Participant[] };
    }),
  );
  return <AdminTab sections={sections} />;
}
