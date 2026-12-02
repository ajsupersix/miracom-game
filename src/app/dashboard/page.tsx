import { TeamsProvider } from "@/components/TeamsProvider";
import { requireTeamOrAdmin } from "@/lib/auth";
import type { StageInfo } from "@/lib/leaderboard";
import { loadEventInfo } from "@/lib/load-event-info";
import { loadTeams } from "@/lib/load-teams";
import type { EventState, Game } from "@/lib/types";
import Dashboard from "./Dashboard";

export default async function DashboardPage() {
  const { supabase } = await requireTeamOrAdmin("/dashboard");
  const [games, state, teams, info, stages] = await Promise.all([
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
    loadTeams(supabase),
    loadEventInfo(supabase),
    supabase.from("stages").select("id, game_id, sort_order").order("sort_order").returns<StageInfo[]>(),
  ]);
  const error = games.error ?? state.error ?? stages.error;
  if (error) throw new Error(error.message);

  return (
    <TeamsProvider initial={teams}>
      <Dashboard games={games.data!} stages={stages.data!} initial={state.data!} initialInfo={info} />
    </TeamsProvider>
  );
}
