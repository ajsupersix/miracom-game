"use client";

import { useEventState } from "@/hooks/useEventState";
import type { EventState, TeamUser } from "@/lib/types";
import TeamPanel, { type TeamEmail } from "../../admin/TeamPanel";
import Roster from "../Roster";
import { useHostRun } from "../run";
import TeamSettings from "../TeamSettings";

export default function TeamsTab({ initial, users, emails }: { initial: EventState; users: TeamUser[]; emails: TeamEmail[] }) {
  const { state } = useEventState(initial);
  const { run, busy, message } = useHostRun();

  return (
    <main className="host-ui mx-auto max-w-[1760px] px-4 py-6 xl:px-20 xl:py-10">
      <h1 className="mb-8 text-[32px] font-bold">팀 배정</h1>
      {message && (
        <p role="status" className="mb-4 text-gold">
          {message}
        </p>
      )}
      <div className="grid gap-10 xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)_minmax(0,1fr)] xl:items-start">
        <TeamSettings busy={busy} run={run} />
        <div className="space-y-10">
          <Roster live={state.phase === "live"} />
        </div>
        <div className="rounded-3xl surface p-8">
          <h2 className="mb-6 text-xl font-bold">이메일 사전 배정 · 로그인 사용자</h2>
          <TeamPanel users={users} emails={emails} />
        </div>
      </div>
    </main>
  );
}
