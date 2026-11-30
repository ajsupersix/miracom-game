import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

/** 로그인 + 이름 확인을 마친 사용자만 통과시킨다. */
export async function requireProfile(next = "/") {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) redirect(`/login?next=${encodeURIComponent(next)}`);

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!profile) redirect(`/welcome?next=${encodeURIComponent(next)}`);

  return { supabase, userId, displayName: profile.display_name as string };
}
