"use client";

import { useCallback, useEffect, useState } from "react";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { useOnlineUsers } from "@/hooks/usePresence";
import { createClient } from "@/lib/supabase/client";
import type { Team, TeamUser } from "@/lib/types";
import Link from "next/link";

/** 진행 화면용 접속 현황: 팀별 접속자 수와 팀 미배정 인원. 미배정이 있으면 팀 배정 탭으로 안내한다. */
export default function OnlineSummary() {
  const teams = useTeams();
  const { ids } = useTeamBook();
  const online = useOnlineUsers();
  const [users, setUsers] = useState<TeamUser[]>([]);

  const load = useCallback(async () => {
    const { data } = await createClient().rpc("admin_users");
    if (data) setUsers(data as TeamUser[]);
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 5000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, teams.revision]);

  const players = users.filter((u) => !u.is_admin);
  const unassigned = players.filter((u) => u.team === null).length;
  const teamOf = new Map(users.map((u) => [u.user_id, u]));
  const connected = (team: Team) => online.filter((id) => teamOf.get(id)?.is_admin === false && teamOf.get(id)?.team === team).length;

  return (
    <section className="space-y-3 rounded-3xl surface p-8">
      <h2 className="text-xl font-bold">
        접속 중 <span className="text-gold">{online.length}명</span>
      </h2>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 tabular-nums">
        {ids.map((id) => (
          <li key={id} className={`truncate ${teams[id].text}`}>
            {teams[id].name} {connected(id)}명
          </li>
        ))}
      </ul>
      <p className={unassigned > 0 ? "text-gold" : "text-white/70"} role="status">
        팀 미배정 {unassigned}명
        {unassigned > 0 && (
          <Link href="/host/teams" className="ml-3 font-bold underline">
            팀 배정 ▶
          </Link>
        )}
      </p>
    </section>
  );
}
