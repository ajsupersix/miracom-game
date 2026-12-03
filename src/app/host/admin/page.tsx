import { requireHost } from "@/lib/host-auth";
import type { Game, Participant, TeamUser } from "@/lib/types";
import AdminTab from "./AdminTab";

/** 관리: 기록 초기화, 가입자 삭제. 행사 중에는 쓰지 않는다. */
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
  const users = await supabase.rpc("admin_users");
  if (users.error) throw new Error(users.error.message);
  const participantCount = (users.data as TeamUser[]).filter((u) => !u.is_admin).length;
  return <AdminTab sections={sections} participantCount={participantCount} />;
}
