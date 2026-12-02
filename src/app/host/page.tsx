import { requireHost } from "@/lib/host-auth";
import { loadEventInfo } from "@/lib/load-event-info";
import type { EventState, Game } from "@/lib/types";
import HostPanel, { type Stage } from "./HostPanel";

/** 진행: 행사 중에 띄워 두는 화면 */
export default async function HostPage() {
  const { supabase } = await requireHost("/host");
  const [stages, games, state, info] = await Promise.all([
    supabase.from("stages").select("id, title, game_id").order("sort_order").returns<Stage[]>(),
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
    loadEventInfo(supabase),
  ]);
  const error = stages.error ?? games.error ?? state.error;
  if (error) throw new Error(error.message);

  return <HostPanel stages={stages.data!} games={games.data!} initial={state.data!} initialInfo={info} />;
}
