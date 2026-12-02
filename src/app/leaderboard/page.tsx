import Header from "@/components/Header";
import { TeamsProvider } from "@/components/TeamsProvider";
import { requireTeamOrAdmin } from "@/lib/auth";
import type { StageInfo } from "@/lib/leaderboard";
import { loadTeams } from "@/lib/load-teams";
import type { EventState, Game } from "@/lib/types";
import LeaderboardView from "./LeaderboardView";

export default async function LeaderboardPage() {
  const { supabase, userId, displayName } = await requireTeamOrAdmin("/leaderboard");
  // 탭은 games 테이블에 등록된 순서대로 만든다. 게임 유형과 순위 기준도 games 설정을 따른다.
  const [games, stages, state, teams] = await Promise.all([
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.from("stages").select("id, game_id, sort_order").order("sort_order").returns<StageInfo[]>(),
    supabase.rpc("get_event_state").single<EventState>(),
    loadTeams(supabase),
  ]);
  const error = games.error ?? stages.error ?? state.error;
  if (error) throw new Error(error.message);

  return (
    <>
      <Header displayName={displayName} />
      <TeamsProvider initial={teams}>
        <main className="mx-auto max-w-xl px-4 py-6">
          <h1 className="mb-4 text-2xl font-bold">리더보드</h1>
          <LeaderboardView games={games.data!} stages={stages.data!} initial={state.data!} userId={userId} />
        </main>
      </TeamsProvider>
    </>
  );
}
