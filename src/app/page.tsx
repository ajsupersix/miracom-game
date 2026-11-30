import Link from "next/link";
import Header from "@/components/Header";
import Title from "@/components/Title";
import { requireProfile } from "@/lib/auth";
import type { Game } from "@/lib/types";

export default async function HomePage() {
  const { supabase, userId, displayName } = await requireProfile("/");
  const [games, attempts] = await Promise.all([
    supabase.from("games").select("*").order("sort_order").returns<Game[]>(),
    supabase.from("attempts").select("game_id").eq("user_id", userId),
  ]);
  if (games.error || attempts.error) throw new Error((games.error ?? attempts.error)!.message);

  return (
    <>
      <Header displayName={displayName} />
      <main className="mx-auto max-w-xl px-4 py-10">
        <div className="text-center">
          <Title className="text-3xl" />
          <p className="mt-5 text-white/70">{displayName} 님, 반갑습니다.</p>
        </div>

        <ul className="mt-8 space-y-4">
          {games.data.map((game) => {
            const used = attempts.data.filter((a) => a.game_id === game.id).length;
            const left = Math.max(game.max_attempts - used, 0);
            return (
              <li key={game.id}>
                <Link
                  href={`/games/${game.id}`}
                  className="block rounded-3xl border border-gold/30 bg-white/5 p-6 transition active:scale-[0.99]"
                >
                  <h2 className="text-2xl font-bold">{game.title}</h2>
                  <p className="mt-2 text-white/70">{game.description}</p>
                  <p className="mt-4 flex items-center justify-between">
                    <span className="text-gold">
                      {game.is_open ? `남은 도전 ${left} / ${game.max_attempts}` : "지금은 참여할 수 없습니다"}
                    </span>
                    <span className="rounded-full bg-brand px-4 py-2 text-sm font-bold">
                      {game.is_open && left > 0 ? "도전하기" : "기록 보기"}
                    </span>
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
        {games.data.length === 0 && <p className="mt-8 text-center text-white/60">준비된 게임이 없습니다.</p>}
      </main>
    </>
  );
}
