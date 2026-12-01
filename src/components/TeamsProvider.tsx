"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { TEAM_STYLE } from "@/lib/teams";
import type { Team, TeamInfo } from "@/lib/types";

const POLL_MS = 5000;

const TeamsContext = createContext<TeamInfo[] | null>(null);

/** 팀명·정원·인원을 Realtime으로 따라간다. 팀 정보를 보여 주는 화면을 감싼다. */
export function TeamsProvider({ initial, children }: { initial: TeamInfo[]; children: React.ReactNode }) {
  const [teams, setTeams] = useState(initial);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let latest = 0;
    let debounce: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      const request = ++latest;
      const { data } = await supabase.rpc("get_teams");
      if (active && data && request === latest) setTeams(data as TeamInfo[]);
    };
    const channel = supabase
      .channel(`teams:${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "teams" }, () => {
        clearTimeout(debounce);
        debounce = setTimeout(load, 200);
      });

    void load();
    void supabase.realtime.setAuth().then(() => {
      if (active) channel.subscribe((status) => status === "SUBSCRIBED" && void load());
    });
    const poll = setInterval(load, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      clearTimeout(debounce);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, []);

  return <TeamsContext value={teams}>{children}</TeamsContext>;
}

/** 팀별 이름·색·정원·인원. revision은 이름이나 배정이 바뀌면 달라진다. */
export function useTeams() {
  const list = useContext(TeamsContext);
  if (!list) throw new Error("TeamsProvider가 필요합니다.");

  return useMemo(() => {
    const of = (id: Team) => {
      const info = list.find((t) => t.team === id)!;
      return { ...TEAM_STYLE[id], name: info.name, capacity: info.capacity, members: info.members };
    };
    return { A: of("A"), B: of("B"), revision: list.map((t) => t.updated_at).join() };
  }, [list]);
}
