import { requireHost } from "@/lib/host-auth";
import type { EventState, Game } from "@/lib/types";
import type { Stage } from "../HostPanel";
import GamesTab from "./GamesTab";

/** 게임 설정: 게임별 탭 + 공통 */
export default async function HostGamesPage() {
  const { supabase } = await requireHost("/host/games");
  const [games, stages, state] = await Promise.all([
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.from("stages").select("id, title, game_id").order("sort_order").returns<Stage[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
  ]);
  const error = games.error ?? stages.error ?? state.error;
  if (error) throw new Error(error.message);
  return <GamesTab games={games.data!} stages={stages.data!} initial={state.data!} />;
}
