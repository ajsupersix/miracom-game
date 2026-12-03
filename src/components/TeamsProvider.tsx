"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { readableTeamText, textOnTeam } from "@/lib/teams";
import type { Team, TeamInfo } from "@/lib/types";

const POLL_MS = 5000;

const TeamsContext = createContext<TeamInfo[] | null>(null);

/** 팀 하나의 표시 정보. text/bg/border/soft는 DB의 팀 색으로 만든 클래스 이름이다. */
export type TeamEntry = {
  id: Team;
  name: string;
  color: string;
  capacity: number;
  members: number;
  text: string;
  bg: string;
  border: string;
  /** 20% 투명도의 배경 */
  soft: string;
};

const FALLBACK_COLOR = "#8892a6";
const safe = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_");

/** 팀 색은 DB(teams.color)가 정한다. 모든 화면이 같은 색을 쓰도록 클래스를 한곳에서 만든다. */
function teamCss(list: TeamInfo[]) {
  return list
    .map((t) => {
      const c = /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : FALLBACK_COLOR;
      const id = safe(t.team);
      return (
        // 글자는 바탕에서 읽히도록 보정하고, 팀 색 바탕 위 글자는 흰색/검정 중 읽히는 쪽을 쓴다.
        `.team-${id}-text{color:${readableTeamText(c)}}.team-${id}-bg{background-color:${c};color:${textOnTeam(c)}}` +
        `.team-${id}-border{border-color:${c}}.team-${id}-soft{background-color:color-mix(in srgb,${c} 20%,transparent)}`
      );
    })
    .join("");
}

/** 팀명·색·정원·인원을 Realtime으로 따라간다. 팀 정보를 보여 주는 화면을 감싼다. */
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

  const css = useMemo(() => teamCss(teams), [teams]);
  return (
    <TeamsContext value={teams}>
      <style>{css}</style>
      {children}
    </TeamsContext>
  );
}

function entryOf(info: TeamInfo | undefined, id: Team): TeamEntry {
  const key = safe(id);
  return {
    id,
    name: info?.name ?? id,
    color: info?.color ?? FALLBACK_COLOR,
    capacity: info?.capacity ?? 0,
    members: info?.members ?? 0,
    text: `team-${key}-text`,
    bg: `team-${key}-bg`,
    border: `team-${key}-border`,
    soft: `team-${key}-soft`,
  };
}

/** 표시 순서대로의 팀 목록과 id로 찾는 맵. revision은 이름이나 배정이 바뀌면 달라진다. */
export function useTeamBook() {
  const list = useContext(TeamsContext);
  if (!list) throw new Error("TeamsProvider가 필요합니다.");

  return useMemo(() => {
    const entries = [...list].sort((a, b) => a.sort_order - b.sort_order || a.team.localeCompare(b.team));
    const ordered = entries.map((t) => entryOf(t, t.team));
    const byId = new Map(ordered.map((e) => [e.id, e]));
    return {
      list: ordered,
      ids: ordered.map((e) => e.id),
      /** 목록에 없는 id(비활성 팀 등)도 화면이 깨지지 않게 기본값을 돌려준다. */
      get: (id: Team) => byId.get(id) ?? entryOf(undefined, id),
      revision: list.map((t) => t.updated_at).join(),
    };
  }, [list]);
}

/** teams[id].name처럼 id로 바로 꺼내 쓰는 형태. 순서가 필요하면 useTeamBook()을 쓴다. */
export function useTeams() {
  const book = useTeamBook();
  return useMemo(
    () =>
      new Proxy({} as Record<Team, TeamEntry> & { revision: string }, {
        get: (_, key) => (key === "revision" ? book.revision : typeof key === "string" ? book.get(key) : undefined),
      }),
    [book],
  );
}
