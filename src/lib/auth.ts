import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Team } from "./types";

/** 로그인 정보. 비로그인이면 undefined, 서버 장애로 확인하지 못하면 오류를 던져 "다시 시도" 화면이 뜬다. */
export async function getClaims(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.auth.getClaims();
  if (isAuthRetryableFetchError(error)) throw error;
  return data?.claims;
}

/** 로그인 + 이름 확인을 마친 사용자만 통과시킨다. */
export async function requireProfile(next = "/") {
  const supabase = await createClient();
  const userId = (await getClaims(supabase))?.sub;
  if (!userId) redirect(`/login?next=${encodeURIComponent(next)}`);

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!profile) redirect(`/confirm-name?next=${encodeURIComponent(next)}`);

  return { supabase, userId, displayName: profile.display_name as string };
}

/** 팀이 배정된 참가자만 통과시킨다. */
export async function requireParticipant(next = "/") {
  const profile = await requireProfile(next);
  const { data, error } = await profile.supabase.rpc("my_team");
  if (error) throw new Error(error.message);
  if (!data) redirect("/waiting");
  return { ...profile, team: data as Team };
}

/** 조회 화면: 팀이 있거나 관리자면 통과시킨다. */
export async function requireTeamOrAdmin(next: string) {
  const profile = await requireProfile(next);
  const [team, admin] = await Promise.all([profile.supabase.rpc("my_team"), profile.supabase.rpc("is_admin")]);
  const error = team.error ?? admin.error;
  if (error) throw new Error(error.message);
  if (!team.data && admin.data !== true) redirect("/waiting");
  return profile;
}
