import { requireHost } from "@/lib/host-auth";
import { loadEventInfo } from "@/lib/load-event-info";
import EventInfoPanel from "../EventInfoPanel";

/** 행사 정보: 환영 메시지, 일시, 장소, 지도 링크 */
export default async function HostEventPage() {
  const { supabase } = await requireHost("/host/event");
  const info = await loadEventInfo(supabase);
  return (
    <main className="host-ui mx-auto max-w-[1760px] px-4 py-6 xl:px-20 xl:py-10 [&>*]:max-w-[900px]">
      <h1 className="mb-8 text-[40px] font-bold">행사 정보</h1>
      <EventInfoPanel initial={info} />
    </main>
  );
}
