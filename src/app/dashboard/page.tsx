import { TeamsProvider } from "@/components/TeamsProvider";
import { requireTeamOrAdmin } from "@/lib/auth";
import { loadEventInfo } from "@/lib/load-event-info";
import { loadTeams } from "@/lib/load-teams";
import type { EventState, Game } from "@/lib/types";
import Dashboard from "./Dashboard";

export default async function DashboardPage() {
  const { supabase } = await requireTeamOrAdmin("/dashboard");
  const [games, state, teams, info] = await Promise.all([
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
    loadTeams(supabase),
    loadEventInfo(supabase),
  ]);
  if (games.error || state.error) throw new Error((games.error ?? state.error)!.message);

  return (
    <TeamsProvider initial={teams}>
      <Dashboard games={games.data} initial={state.data} initialInfo={info} />
    </TeamsProvider>
  );
}
