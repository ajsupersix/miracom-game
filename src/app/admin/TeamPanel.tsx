"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { TEAMS } from "@/lib/teams";
import type { Team } from "@/lib/types";
import { removeTeamEmail, saveTeamEmails, setMemberTeam } from "./actions";

export type TeamUser = {
  user_id: string;
  display_name: string | null;
  email: string | null;
  team: Team | null;
  assigned_directly: boolean;
};
export type TeamEmail = { email: string; team: Team; signed_in: boolean };

const initial = { message: "", failed: false };

function Status({ state }: { state: typeof initial }) {
  if (!state.message) return null;
  return (
    <p role="status" className={`text-sm ${state.failed ? "text-red-300" : "text-gold"}`}>
      {state.message}
    </p>
  );
}

export default function TeamPanel({ users, emails }: { users: TeamUser[]; emails: TeamEmail[] }) {
  const router = useRouter();
  const [saved, save, saving] = useActionState(saveTeamEmails, initial);
  const [member, assign, assigning] = useActionState(setMemberTeam, initial);
  const [removed, remove, removing] = useActionState(removeTeamEmail, initial);
  const unassigned = users.filter((u) => !u.team);
  const assigned = users.filter((u) => u.team);

  const userRow = (u: TeamUser) => (
    <li key={u.user_id} className="flex items-center gap-2 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">
          {u.display_name ?? "(이름 미확인)"}
          {u.team && <span className={`ml-2 text-sm ${TEAMS[u.team].text}`}>{TEAMS[u.team].name}</span>}
        </span>
        <span className="block truncate text-xs text-white/50">{u.email ?? "이메일 없음"}</span>
      </span>
      <form action={assign} className="flex shrink-0 gap-2 text-sm font-bold">
        <input type="hidden" name="userId" value={u.user_id} />
        {(["A", "B"] as const).map((team) => (
          <button
            key={team}
            name="team"
            value={team}
            disabled={assigning || u.team === team}
            className={`rounded-xl px-3 py-2 disabled:opacity-30 ${TEAMS[team].bg}`}
          >
            {TEAMS[team].name}
          </button>
        ))}
        {u.assigned_directly && (
          <button name="team" value="" disabled={assigning} className="rounded-xl border border-white/20 px-3 py-2">
            해제
          </button>
        )}
      </form>
    </li>
  );

  return (
    <section className="space-y-8">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">팀 미배정 로그인 사용자 {unassigned.length}명</h2>
          <button type="button" onClick={() => router.refresh()} className="text-sm text-white/60 underline">
            새로고침
          </button>
        </div>
        <Status state={member} />
        {unassigned.length === 0 ? (
          <p className="text-sm text-white/60">없습니다.</p>
        ) : (
          <ul className="divide-y divide-white/10">{unassigned.map(userRow)}</ul>
        )}
      </div>

      <form action={save} className="space-y-3">
        <h2 className="text-lg font-bold">이메일로 팀 배정</h2>
        <p className="text-sm text-white/60">
          줄바꿈이나 쉼표로 구분해 붙여 넣으세요. 목록에 있는 이메일은 추가하거나 팀을 바꾸며, 없는 이메일은 그대로 둡니다.
        </p>
        {(["A", "B"] as const).map((team) => (
          <label key={team} className="block">
            <span className={`font-bold ${TEAMS[team].text}`}>{TEAMS[team].name} 이메일</span>
            <textarea
              name={team}
              rows={5}
              className="mt-1 w-full rounded-2xl border border-white/20 bg-white/10 p-3 text-sm outline-none focus:border-gold"
            />
          </label>
        ))}
        <button disabled={saving} className="w-full rounded-2xl bg-brand py-4 font-bold disabled:opacity-50">
          {saving ? "저장 중…" : "배정 저장"}
        </button>
        <Status state={saved} />
      </form>

      <div className="space-y-3">
        <h2 className="text-lg font-bold">
          등록된 이메일 (A팀 {emails.filter((e) => e.team === "A").length} · B팀{" "}
          {emails.filter((e) => e.team === "B").length})
        </h2>
        <Status state={removed} />
        <ul className="divide-y divide-white/10 text-sm">
          {emails.map((e) => (
            <li key={e.email} className="flex items-center gap-3 py-2">
              <span className={`w-10 font-bold ${TEAMS[e.team].text}`}>{TEAMS[e.team].name}</span>
              <span className="min-w-0 flex-1 truncate">{e.email}</span>
              <span className="text-xs text-white/50">{e.signed_in ? "로그인함" : "로그인 전"}</span>
              <form action={remove}>
                <input type="hidden" name="email" value={e.email} />
                <button disabled={removing} className="text-white/60 underline">
                  삭제
                </button>
              </form>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-bold">
          팀이 정해진 로그인 사용자 (A팀 {assigned.filter((u) => u.team === "A").length} · B팀{" "}
          {assigned.filter((u) => u.team === "B").length})
        </h2>
        <ul className="divide-y divide-white/10">{assigned.map(userRow)}</ul>
      </div>
    </section>
  );
}
