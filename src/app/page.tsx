import Header from "@/components/Header";
import { requireParticipant } from "@/lib/auth";
import type { EventState, Game } from "@/lib/types";
import EventScreen from "./EventScreen";

export default async function HomePage() {
  const { supabase, userId, displayName, team } = await requireParticipant("/");
  const [games, state] = await Promise.all([
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
  ]);
  if (games.error || state.error) throw new Error((games.error ?? state.error)!.message);

  return (
    <>
      <Header displayName={displayName} />
      <EventScreen initial={state.data} games={games.data} userId={userId} displayName={displayName} team={team} />
    </>
  );
}
