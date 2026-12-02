import { notFound } from "next/navigation";
import { requireProfile } from "./auth";

/** 호스트 화면 접근 확인: 로그인한 관리자만 통과. /host 아래 모든 페이지가 같은 검사를 쓴다. */
export async function requireHost(path: string) {
  const profile = await requireProfile(path);
  const admin = await profile.supabase.rpc("is_admin");
  if (admin.error) throw new Error(admin.error.message);
  if (admin.data !== true) notFound();
  return profile;
}
