import type { createClient } from "./supabase/server";
import type { TeamInfo } from "./types";

/** 서버에서 팀 정보를 읽는다. 첫 화면부터 설정된 팀명이 보이게 한다. */
export async function loadTeams(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.rpc("get_teams");
  if (error) throw new Error(error.message);
  return data as TeamInfo[];
}
