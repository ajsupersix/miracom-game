"use server";

import { redirect } from "next/navigation";
import { safePath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

export async function confirmName(_prev: { error: string }, formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_display_name", { p_name: String(formData.get("name") ?? "") });

  if (error && !error.message.includes("NAME_ALREADY_CONFIRMED")) {
    return {
      error: error.message.includes("INVALID_NAME")
        ? "이름은 2~20자로 입력해 주세요."
        : "저장하지 못했습니다. 다시 시도해 주세요.",
    };
  }
  redirect(safePath(formData.get("next")));
}
