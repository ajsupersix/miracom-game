import Header from "@/components/Header";
import { TeamsProvider } from "@/components/TeamsProvider";
import { requireHost } from "@/lib/host-auth";
import { loadTeams } from "@/lib/load-teams";
import type { EventState } from "@/lib/types";
import HostShell from "./HostShell";

/** 호스트 공통 틀: 관리자 확인, 상단 탭 메뉴, 현재 스테이지 상태. 각 페이지도 같은 검사를 한 번 더 한다. */
export default async function HostLayout({ children }: { children: React.ReactNode }) {
  const { supabase, displayName } = await requireHost("/host");
  const [state, teams] = await Promise.all([supabase.rpc("get_event_state").single<EventState>(), loadTeams(supabase)]);
  if (state.error) throw new Error(state.error.message);

  return (
    <>
      <Header displayName={displayName} />
      <TeamsProvider initial={teams}>
        <HostShell initial={state.data!}>{children}</HostShell>
      </TeamsProvider>
    </>
  );
}
