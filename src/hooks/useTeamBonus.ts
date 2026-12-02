"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TeamBonus } from "@/lib/types";

const POLL_MS = 10000;

type Options = {
  /** 이 화면을 연 뒤에 새로 지급된 응원 점수가 도착할 때 한 번씩 불린다. (대시보드 연출용) */
  onInsert?: (bonus: TeamBonus) => void;
};

/**
 * 응원 점수 내역(최신순, 취소한 항목 포함)을 Realtime으로 따라간다.
 * revision은 지급·취소가 있을 때마다 달라져서, 팀 점수를 다시 읽을 때 쓴다.
 */
export function useTeamBonus({ onInsert }: Options = {}) {
  const [items, setItems] = useState<TeamBonus[]>([]);
  const handler = useRef(onInsert);
  useEffect(() => {
    handler.current = onInsert;
  });

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const seen = new Set<string>(); // 처음 읽은 내역은 연출하지 않는다.
    let first = true;

    const load = async () => {
      const { data, error } = await supabase
        .from("team_bonus")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200)
        .returns<TeamBonus[]>();
      // 0009 마이그레이션 전에는 응원 점수가 없는 것으로 본다.
      if (!active || error || !data) return;
      if (first) data.forEach((row) => seen.add(row.id));
      first = false;
      setItems(data);
    };

    const channel = supabase.channel(`bonus:${crypto.randomUUID()}`).on(
      "postgres_changes",
      { event: "*", schema: "public", table: "team_bonus" },
      (payload) => {
        if (payload.eventType === "INSERT") {
          const row = payload.new as TeamBonus;
          setItems((prev) => (prev.some((item) => item.id === row.id) ? prev : [row, ...prev]));
          if (!seen.has(row.id)) {
            seen.add(row.id);
            handler.current?.(row);
          }
        } else if (payload.eventType === "UPDATE") {
          const row = payload.new as TeamBonus;
          setItems((prev) => prev.map((item) => (item.id === row.id ? row : item)));
        } else {
          void load(); // 전체 초기화로 지워진 경우
        }
      },
    );

    void load();
    void supabase.realtime.setAuth().then(() => {
      if (active) channel.subscribe((status) => status === "SUBSCRIBED" && void load());
    });
    const poll = setInterval(load, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, []);

  const revision = useMemo(() => items.map((b) => b.id + (b.cancelled_at ? "x" : "")).join(), [items]);
  return { items, revision };
}
