"use client";

import Link from "next/link";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import type { Presence } from "@/hooks/usePresence";
import type { Team, TeamUser } from "@/lib/types";
import { ago } from "./Roster";

/**
 * 진행 화면용 접속 현황: 가입자 / 접속 중 / 팀 배정됨, 팀별 "접속 / 배정", 참가자별 상태와 마지막 접속 시각.
 * 접속 중 = 마지막 하트비트가 30초 안 (서버 판정). 숫자는 모두 호스트·관리자 계정을 뺀 참가자 기준이다.
 */
export default function OnlineSummary({ presence }: { presence: Presence }) {
  const teams = useTeams();
  const { ids } = useTeamBook();
  const { users, error } = presence;

  const players = users.filter((u) => !u.is_admin);
  const hostsOnline = users.filter((u) => u.is_admin && u.online).length;
  const onlinePlayers = players.filter((u) => u.online);
  const assigned = players.filter((u) => u.team !== null).length;
  const unassigned = players.length - assigned;
  const count = (list: TeamUser[], team: Team) => list.filter((u) => u.team === team).length;
  // 접속 중인 사람을 먼저, 그다음 최근에 접속한 순서
  const sorted = [...players].sort(
    (a, b) => Number(!!b.online) - Number(!!a.online) || (b.last_seen_at ?? "").localeCompare(a.last_seen_at ?? ""),
  );

  return (
    <section className="space-y-3 border-t border-white/10 pt-6" aria-label="접속 현황">
      <dl className="grid grid-cols-3 gap-4 text-center">
        <div>
          <dt className="text-white/70">가입자</dt>
          <dd className="text-3xl font-bold tabular-nums">{players.length}명</dd>
        </div>
        <div>
          <dt className="text-white/70">접속 중</dt>
          <dd className="text-3xl font-bold text-gold tabular-nums">{onlinePlayers.length}명</dd>
        </div>
        <div>
          <dt className="text-white/70">팀 배정됨</dt>
          <dd className="text-3xl font-bold tabular-nums">{assigned}명</dd>
        </div>
      </dl>
      <p className="text-center text-white/70">
        호스트 제외 · 호스트·관리자 접속 {hostsOnline}명 · 30초 안에 신호가 온 사람을 접속 중으로 셉니다
      </p>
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

      {players.length > 0 && (
        <details>
          <summary className="cursor-pointer text-white/70">참가자별 접속 상태 ({players.length}명)</summary>
          <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto">
            {sorted.map((u) => (
              <li key={u.user_id} className="flex items-center gap-3">
                {/* 상태는 색 점과 글자로 함께 보인다. (색만으로 구분하지 않는다) */}
                <span
                  aria-hidden
                  className={`size-3 shrink-0 rounded-full ${u.online ? "bg-success-line" : "border-2 border-white/55"}`}
                />
                <span className="min-w-0 flex-1 truncate">{u.display_name ?? "(이름 미확인)"}</span>
                {u.team && <span className={`shrink-0 ${teams[u.team].text}`}>{teams[u.team].name}</span>}
                <span className={`w-36 shrink-0 text-right ${u.online ? "text-success" : "text-white/65"}`}>
                  {u.online ? "접속 중" : "끊김"} · {ago(u.last_seen_at)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {error && (
        <p role="alert" className="text-danger">
          {error} 5초 뒤 다시 시도합니다. 게임 진행은 계속할 수 있습니다.
        </p>
      )}
    </section>
  );
}
