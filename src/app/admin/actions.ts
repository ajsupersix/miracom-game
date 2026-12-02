"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { loadTeams } from "@/lib/load-teams";
import { parseEmails } from "@/lib/teams";

type Result = { message: string; failed: boolean };

/** 팀 배정 함수를 실행하고 결과 문구를 만든다. 권한 확인은 DB 함수에서 한다. */
async function teamRpc(fn: string, args: Record<string, unknown>, done: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    return {
      failed: true,
      message: error.message.includes("NOT_ADMIN")
        ? "관리자 권한이 없습니다."
        : error.message.includes("STAGE_LIVE")
          ? "게임 진행 중에는 팀을 옮길 수 없습니다."
          : "저장하지 못했습니다. 입력을 확인하고 다시 시도해 주세요.",
    };
  }
  refresh();
  return { failed: false, message: done };
}

export async function saveTeamEmails(_prev: Result, formData: FormData): Promise<Result> {
  // 팀 수는 DB(teams)가 정한다. 팀마다 같은 이름(팀 id)의 입력란에서 이메일을 읽는다.
  const teams = await loadTeams(await createClient());
  const parsed = teams.map((t) => ({ team: t, ...parseEmails(String(formData.get(t.team) ?? "")) }));
  const invalid = parsed.flatMap((p) => p.invalid);
  if (invalid.length) return { failed: true, message: `이메일 형식을 확인해 주세요: ${invalid.join(", ")}` };

  const owner = new Map<string, string>();
  const both = new Set<string>();
  for (const p of parsed) {
    for (const email of p.emails) {
      if (owner.has(email) && owner.get(email) !== p.team.team) both.add(email);
      owner.set(email, p.team.team);
    }
  }
  if (both.size) return { failed: true, message: `두 팀 이상에 있습니다: ${[...both].join(", ")}` };
  const entries = parsed.flatMap((p) => p.emails.map((email) => ({ email, team: p.team.team })));
  if (!entries.length) return { failed: true, message: "이메일을 입력해 주세요." };
  return teamRpc(
    "admin_set_team_emails",
    { p_entries: entries },
    `${parsed.filter((p) => p.emails.length).map((p) => `${p.team.name} ${p.emails.length}명`).join(", ")}을 저장했습니다.`,
  );
}

export async function removeTeamEmail(_prev: Result, formData: FormData) {
  const email = String(formData.get("email") ?? "");
  return teamRpc("admin_remove_team_email", { p_email: email }, `${email} 배정을 삭제했습니다.`);
}

export async function setMemberTeam(_prev: Result, formData: FormData) {
  const team = String(formData.get("team") ?? "") || null;
  return teamRpc(
    "admin_set_member_team",
    { p_user_id: String(formData.get("userId") ?? ""), p_team: team },
    team ? "팀을 배정했습니다." : "미배정으로 되돌렸습니다.",
  );
}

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
