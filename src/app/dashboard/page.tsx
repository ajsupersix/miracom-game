import { requireTeamOrAdmin } from "@/lib/auth";
import type { EventState, Game } from "@/lib/types";
import Dashboard from "./Dashboard";

export default async function DashboardPage() {
  const { supabase } = await requireTeamOrAdmin("/dashboard");
  const [games, state] = await Promise.all([
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
  ]);
  if (games.error || state.error) throw new Error((games.error ?? state.error)!.message);

  return <Dashboard games={games.data} initial={state.data} />;
}
