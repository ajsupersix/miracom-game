"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// 권한 확인은 admin_reset 함수(DB)에서 한다.
export async function resetGame(_prev: { message: string; failed: boolean }, formData: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_reset", {
    p_game_id: String(formData.get("gameId") ?? ""),
    p_scope: String(formData.get("scope") ?? ""),
  });

  if (error) {
    return {
      failed: true,
      message: error.message.includes("NOT_ADMIN")
        ? "관리자 권한이 없습니다."
        : "초기화하지 못했습니다. 다시 시도해 주세요.",
    };
  }
  refresh();
  return { failed: false, message: `${data}명을 초기화했습니다.` };
}
