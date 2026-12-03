// 클라이언트 컴포넌트에서 import하면 빌드가 실패한다. (Next.js 내장, 패키지 설치 불필요)
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/**
 * 서비스 롤(비밀 키) 클라이언트. RLS를 건너뛰므로 Server Action 안에서, 호스트 확인을 마친 뒤에만 쓴다.
 * 비밀 키는 NEXT_PUBLIC_이 아니라서 브라우저 번들에 들어가지 않는다.
 */
export function createAdminClient() {
  const { url } = supabaseEnv();
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY가 설정되지 않았습니다. (Vercel 환경 변수, 서버 전용)");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
