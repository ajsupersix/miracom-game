"use client";

import { useCallback, useEffect, useState } from "react";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import type { Presence } from "@/hooks/usePresence";
import { createClient } from "@/lib/supabase/client";
import type { Team, TeamUser } from "@/lib/types";
import Link from "next/link";

/**
 * 진행 화면용 접속 현황: 가입자 / 현재 접속 / 팀 배정을 나눠 보이고, 팀별로 "접속 / 배정" 인원을 보인다.
 * 숫자는 모두 호스트·관리자 계정을 뺀 참가자 기준이다. 미배정이 있으면 팀 배정 탭으로 안내한다.
 */
export default function OnlineSummary({ presence }: { presence: Presence }) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc("admin_users");
    if (data) setUsers(data as TeamUser[]);
    setLoadError(error ? `참가자 목록을 불러오지 못했습니다. (코드 ${error.code || "없음"})` : "");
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
  const onlineIds = new Set(presence.online);
  const onlinePlayers = players.filter((u) => onlineIds.has(u.user_id));
  const assigned = players.filter((u) => u.team !== null).length;
  const unassigned = players.length - assigned;
  const count = (list: TeamUser[], team: Team) => list.filter((u) => u.team === team).length;

  return (
    <section className="space-y-3 border-t border-white/10 pt-6" aria-label="접속 현황">
      <dl className="grid grid-cols-3 gap-4 text-center">
        <div>
          <dt className="text-white/70">가입자</dt>
          <dd className="text-3xl font-bold tabular-nums">{players.length}명</dd>
        </div>
        <div>
          <dt className="text-white/70">현재 접속</dt>
          <dd className="text-3xl font-bold text-gold tabular-nums">{onlinePlayers.length}명</dd>
        </div>
        <div>
          <dt className="text-white/70">팀 배정됨</dt>
          <dd className="text-3xl font-bold tabular-nums">{assigned}명</dd>
        </div>
      </dl>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 tabular-nums">
        {ids.map((id) => (
          <li key={id} className="flex justify-between gap-2">
            <span className={`truncate ${teams[id].text}`}>{teams[id].name}</span>
            <span className="shrink-0">
              접속 {count(onlinePlayers, id)} / 배정 {count(players, id)}
            </span>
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
      {!presence.connected && (
        <p role="alert" className="text-danger">
          접속 현황 연결이 끊겼습니다. 다시 연결하는 중입니다. 게임 진행은 계속할 수 있습니다.
        </p>
      )}
      {loadError && (
        <p role="alert" className="text-danger">
          {loadError}
        </p>
      )}
    </section>
  );
}
