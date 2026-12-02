import { EMPTY_EVENT_INFO, EVENT_INFO_COLUMNS, type EventInfo } from "./event-info";
import type { createClient } from "./supabase/server";

/**
 * 서버에서 행사 정보를 읽는다. 로그인하지 않아도 읽을 수 있다.
 * 부가 정보라서 실패해도(예: 마이그레이션 전) 게임 화면은 열리도록 빈 값을 돌려준다.
 */
export async function loadEventInfo(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.from("event_info").select(EVENT_INFO_COLUMNS).maybeSingle<EventInfo>();
  if (error) {
    console.error("event_info를 읽지 못했습니다:", error.message);
    return EMPTY_EVENT_INFO;
  }
  return data ?? EMPTY_EVENT_INFO;
}
