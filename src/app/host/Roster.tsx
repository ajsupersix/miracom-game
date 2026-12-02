"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { useOnlineUsers } from "@/hooks/usePresence";
import { createClient } from "@/lib/supabase/client";
import type { Team, TeamUser } from "@/lib/types";

const METHOD = { email: "사전배정", self: "직접선택", admin: "관리자배정" };

/** 접속 현황과 참가자 팀 관리 */
export default function Roster({ live }: { live: boolean }) {
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const online = useOnlineUsers();
  const [users, setUsers] = useState<TeamUser[]>([]);
  // 저장 중인 변경. 서버 응답 전에도 누른 팀이 선택된 것으로 보인다.
  const [saving, setSaving] = useState<Record<string, Team | null>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const { data } = await createClient().rpc("admin_users");
    // 늦게 도착한 이전 목록이 방금 바꾼 팀을 되돌리지 않게 한다.
    if (data && request === latest.current) setUsers(data as TeamUser[]);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 5000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, teams.revision]);

  const teamOf = new Map(users.map((u) => [u.user_id, u.team]));
  const connected = (team: Team | null) => online.filter((id) => (teamOf.get(id) ?? null) === team).length;

  async function move(user: TeamUser, team: Team | null) {
    if (
      team &&
      teams[team].members >= teams[team].capacity &&
      !window.confirm(`${teams[team].name}: 정원(${teams[team].capacity}명)이 찼습니다. 그래도 옮길까요?`)
    )
      return;
    const id = user.user_id;
    const without = <T,>(record: Record<string, T>) =>
      Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));
    setErrors(without);
    setSaving((prev) => ({ ...prev, [id]: team }));
    const { error } = await createClient().rpc("admin_set_member_team", { p_user_id: id, p_team: team });
    if (error) {
      setErrors((prev) => ({
        ...prev,
        [id]: error.message.includes("STAGE_LIVE")
          ? "게임 진행 중에는 팀을 옮길 수 없습니다."
          : error.message.includes("NOT_ADMIN")
            ? "관리자 권한이 없습니다."
            : `바꾸지 못했습니다. (${error.message})`,
      }));
    }
    await load();
    setSaving(without);
  }

  return (
    <>
      <section>
        <h2 className="mb-2 font-bold">
          접속 중 <span className="text-gold">{online.length}명</span>
        </h2>
        <p className="flex flex-wrap gap-4 tabular-nums">
          {TEAM_IDS.map((id) => (
            <span key={id} className={teams[id].text}>
              {teams[id].name} {connected(id)} / {users.filter((u) => u.team === id).length}명
            </span>
          ))}
          <span className="text-white/60">미배정 {connected(null)}명</span>
        </p>
        <p className="mt-1 text-xs text-white/50">참가자 화면이나 리더보드를 열어 둔 사람입니다.</p>
      </section>

      <section>
        <h2 className="mb-1 font-bold">참가자 {users.length}명</h2>
        <p className="text-sm text-white/60">
          {TEAM_IDS.map((id) => `${teams[id].name} ${teams[id].members}/${teams[id].capacity}`).join(" · ")} (로그인 전
          사전 배정 포함)
        </p>
        {live && (
          <p className="mt-2 rounded-xl border border-gold/50 px-3 py-2 text-sm text-gold">
            게임 진행 중에는 팀을 옮길 수 없습니다. 게임을 종료하면 바꿀 수 있습니다. (미배정자 배정은 가능)
          </p>
        )}
        <ul className="mt-2 divide-y divide-white/10">
          {users.map((u) => {
            const pending = Object.hasOwn(saving, u.user_id);
            const selected = pending ? saving[u.user_id] : u.team;
            const locked = live && u.team !== null;
            const name = u.display_name ?? u.email ?? "(이름 미확인)";
            return (
              <li key={u.user_id} className="space-y-2 py-3">
                <p className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-bold">
                    {name}
                    {online.includes(u.user_id) && <span className="ml-2 text-xs font-normal text-gold">접속 중</span>}
                  </span>
                  <span className="shrink-0 text-sm text-white/60" role="status">
                    {pending ? "저장 중…" : u.method ? METHOD[u.method] : ""}
                  </span>
                </p>
                {/* 선택된 칸만 색으로 채운다. */}
                <div role="radiogroup" aria-label={`${name} 팀`} className="grid grid-cols-3 gap-1 rounded-2xl bg-white/5 p-1 sm:grid-cols-5">
                  {[...TEAM_IDS, null].map((id) => {
                    const on = selected === id;
                    return (
                      <button
                        key={id ?? "none"}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={pending || locked}
                        onClick={() => !on && move(u, id)}
                        className={`truncate rounded-xl border-2 px-2 py-2 text-sm font-bold transition disabled:cursor-not-allowed ${
                          on
                            ? `border-white text-white ${id ? teams[id].bg : "bg-neutral-500"}`
                            : `border-transparent text-white/70 ${locked ? "opacity-30" : "hover:bg-white/10"}`
                        }`}
                      >
                        {on && "✓ "}
                        {id ? teams[id].name : "미배정"}
                      </button>
                    );
                  })}
                </div>
                {errors[u.user_id] && (
                  <p role="alert" className="text-sm text-red-300">
                    {errors[u.user_id]}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
