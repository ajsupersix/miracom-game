"use client";

import { useEffect, useState, type ComponentType } from "react";
import type { PlayProps } from "@/games/registry";
import { createClient } from "@/lib/supabase/client";
import type { Attempt, Game } from "@/lib/types";

type Props = { Play: ComponentType<PlayProps>; game: Game; userId: string; open: boolean };

/** 내 도전 내역을 읽은 뒤 게임 화면을 연다. 이후의 갱신은 게임 화면이 맡는다. */
export default function IndividualPlay({ Play, game, userId, open }: Props) {
  const [attempts, setAttempts] = useState<Attempt[] | null>(null);
  const [failed, setFailed] = useState(false);
  const loaded = attempts !== null;

  useEffect(() => {
    if (loaded) return;
    let active = true;
    const load = async () => {
      const { data } = await createClient()
        .from("attempts")
        .select("id, attempt_no, result_value, status")
        .eq("game_id", game.id)
        .eq("user_id", userId)
        .order("attempt_no")
        .returns<Attempt[]>();
      if (!active) return;
      setFailed(!data);
      if (data) setAttempts(data);
    };
    void load();
    // 불러올 때까지 다시 시도한다.
    const retry = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(retry);
    };
  }, [game.id, userId, loaded]);

  if (!attempts) {
    return (
      <p className="py-20 text-center text-white/70" role="status">
        {failed ? "불러오지 못했습니다. 다시 시도 중…" : "게임을 준비하는 중…"}
      </p>
    );
  }
  return <Play game={game} initialAttempts={attempts} open={open} />;
}
