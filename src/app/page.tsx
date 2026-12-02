import Header from "@/components/Header";
import { TeamsProvider } from "@/components/TeamsProvider";
import { requireParticipant } from "@/lib/auth";
import { loadEventInfo } from "@/lib/load-event-info";
import { loadTeams } from "@/lib/load-teams";
import type { EventState, Game } from "@/lib/types";
import EventScreen from "./EventScreen";

export default async function HomePage() {
  const { supabase, userId, displayName, team } = await requireParticipant("/");
  const [games, state, teams, info] = await Promise.all([
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
    loadTeams(supabase),
    loadEventInfo(supabase),
  ]);
  if (games.error || state.error) throw new Error((games.error ?? state.error)!.message);

  return (
    <>
      <Header displayName={displayName} />
      <TeamsProvider initial={teams}>
        <EventScreen
          initial={state.data}
          initialInfo={info}
          games={games.data}
          userId={userId}
          displayName={displayName}
          team={team}
        />
      </TeamsProvider>
    </>
  );
}
