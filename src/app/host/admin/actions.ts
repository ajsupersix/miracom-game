"use server";

import { refresh } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { EventState, TeamUser } from "@/lib/types";
import { DELETE_ALL_WORD } from "./words";

type Result = { message: string; failed: boolean };

const fail = (message: string): Result => ({ failed: true, message });

/** 오류 상세는 서버 로그(Vercel)에 남기고, 화면에는 원인과 코드만 보인다. */
function logged(step: string, error: { code?: string; message: string }, text: string): Result {
  console.error("[admin-delete]", step, error.code ?? "", error.message);
  return fail(`${text} (코드 ${error.code || "없음"})`);
}

/** Server Action은 누구나 호출할 수 있는 엔드포인트라 화면과 별개로 매번 호스트인지 확인한다. */
async function hostSession() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_admin");
  if (error) console.error("[admin-delete] is_admin", error.code, error.message);
  return data === true ? supabase : null;
}

function adminClient() {
  try {
    return createAdminClient();
  } catch (error) {
    console.error("[admin-delete]", (error as Error).message);
    return null;
  }
}

/** 호스트·관리자를 뺀 가입자 전원의 계정과 모든 기록을 지운다. 설정·팀명·제시어·행사 정보·이메일 사전 배정은 남는다. */
export async function deleteAllParticipants(word: string): Promise<Result> {
  if (word !== DELETE_ALL_WORD) return fail(`「${DELETE_ALL_WORD}」를 정확히 입력해 주세요.`);
  const supabase = await hostSession();
  if (!supabase) return fail("관리자 권한이 없습니다.");
  // 비밀 키가 없으면 기록만 지워지고 계정이 남으므로, 아무것도 지우기 전에 확인한다.
  const admin = adminClient();
  if (!admin) return fail("서버에 비밀 키(SUPABASE_SECRET_KEY)가 설정되지 않았습니다. 삭제하지 않았습니다.");

  const users = await supabase.rpc("admin_users");
  if (users.error) return logged("admin_users", users.error, "참가자 목록을 불러오지 못했습니다.");
  const targets = (users.data as TeamUser[]).filter((u) => !u.is_admin);

  // 게임 기록·그림·응원 점수·줄다리기·결과. 계정을 지워도 그림(rr_turns)은 남으므로 먼저 지운다.
  const reset = await supabase.rpc("host_reset_all");
  if (reset.error) return logged("host_reset_all", reset.error, "기록을 지우지 못했습니다. 계정은 그대로입니다.");

  // 계정을 지우면 프로필·팀 배정·도전 기록이 함께 지워진다. (on delete cascade)
  let failed = 0;
  for (const u of targets) {
    const { error } = await admin.auth.admin.deleteUser(u.user_id);
    if (error) {
      failed++;
      console.error("[admin-delete] deleteUser", u.user_id, error.status ?? "", error.message);
    }
  }
  refresh();
  return failed
    ? fail(`${targets.length - failed}명을 삭제했고 ${failed}명은 실패했습니다. 서버 로그를 확인해 주세요.`)
    : { failed: false, message: `참가자 ${targets.length}명의 계정과 모든 기록을 삭제했습니다.` };
}

/** 참가자 한 명의 계정을 지운다. 그 사람이 그린 릴레이 그림은 팀 라운드의 일부라 남는다. (그린 사람만 비워짐) */
export async function deleteParticipant(userId: string): Promise<Result> {
  const supabase = await hostSession();
  if (!supabase) return fail("관리자 권한이 없습니다.");
  const admin = adminClient();
  if (!admin) return fail("서버에 비밀 키(SUPABASE_SECRET_KEY)가 설정되지 않았습니다.");

  const [users, state] = await Promise.all([
    supabase.rpc("admin_users"),
    supabase.rpc("get_event_state").single<EventState>(),
  ]);
  if (users.error) return logged("admin_users", users.error, "참가자 목록을 불러오지 못했습니다.");
  if (state.error) return logged("get_event_state", state.error, "진행 상태를 확인하지 못했습니다.");
  const target = (users.data as TeamUser[]).find((u) => u.user_id === userId);
  if (!target) return fail("이미 삭제된 참가자입니다.");
  if (target.is_admin) return fail("호스트·관리자 계정은 삭제할 수 없습니다.");
  if (state.data.phase === "live") return fail("게임 진행 중에는 삭제할 수 없습니다. 먼저 게임을 종료해 주세요.");

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("[admin-delete] deleteUser", userId, error.status ?? "", error.message);
    return fail(`삭제하지 못했습니다. (${error.status ?? "코드 없음"})`);
  }
  refresh();
  return { failed: false, message: `${target.display_name ?? target.email ?? "참가자"}님을 삭제했습니다.` };
}
