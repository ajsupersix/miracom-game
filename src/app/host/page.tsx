import { notFound } from "next/navigation";
import Header from "@/components/Header";
import { requireProfile } from "@/lib/auth";
import type { EventState, Game } from "@/lib/types";
import HostPanel, { type Stage } from "./HostPanel";

export default async function HostPage() {
  const { supabase, displayName } = await requireProfile("/host");
  const admin = await supabase.rpc("is_admin");
  if (admin.error) throw new Error(admin.error.message);
  if (admin.data !== true) notFound();

  const [stages, games, state] = await Promise.all([
    supabase.from("stages").select("id, title, game_id").order("sort_order").returns<Stage[]>(),
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
  ]);
  const error = stages.error ?? games.error ?? state.error;
  if (error) throw new Error(error.message);

  return (
    <>
      <Header displayName={displayName} />
      <HostPanel stages={stages.data!} games={games.data!} initial={state.data!} />
    </>
  );
}
