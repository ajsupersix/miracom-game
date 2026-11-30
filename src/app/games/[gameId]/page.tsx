import { notFound } from "next/navigation";
import Header from "@/components/Header";
import { gameModules } from "@/games/registry";
import { requireProfile } from "@/lib/auth";
import type { Attempt, Game } from "@/lib/types";

export default async function GamePage({ params }: PageProps<"/games/[gameId]">) {
  const { gameId } = await params;
  const { supabase, userId, displayName } = await requireProfile(`/games/${gameId}`);
  const entry = Object.hasOwn(gameModules, gameId) ? gameModules[gameId] : undefined;
  if (!entry) notFound();

  const [game, attempts] = await Promise.all([
    supabase.from("games").select("*").eq("id", gameId).maybeSingle<Game>(),
    supabase
      .from("attempts")
      .select("id, attempt_no, result_value, status")
      .eq("game_id", gameId)
      .eq("user_id", userId)
      .order("attempt_no")
      .returns<Attempt[]>(),
  ]);
  if (game.error || attempts.error) throw new Error((game.error ?? attempts.error)!.message);
  if (!game.data) notFound();

  const { Play } = entry;
  return (
    <>
      <Header displayName={displayName} />
      <Play game={game.data} initialAttempts={attempts.data} />
    </>
  );
}
