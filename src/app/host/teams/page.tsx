import { requireHost } from "@/lib/host-auth";
import type { EventState, TeamUser } from "@/lib/types";
import type { TeamEmail } from "../../admin/TeamPanel";
import TeamsTab from "./TeamsTab";

/** 팀 배정: 팀명·정원, 참가자 배정/이동, 남은 인원 랜덤 배정, 이메일 사전 배정 */
export default async function HostTeamsPage() {
  const { supabase } = await requireHost("/host/teams");
  const [state, users, emails] = await Promise.all([
    supabase.rpc("get_event_state").single<EventState>(),
    supabase.rpc("admin_users"),
    supabase.rpc("admin_team_emails"),
  ]);
  const error = state.error ?? users.error ?? emails.error;
  if (error) throw new Error(error.message);
  return <TeamsTab initial={state.data!} users={users.data as TeamUser[]} emails={emails.data as TeamEmail[]} />;
}
