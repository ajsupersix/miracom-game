import { EMPTY_EVENT_INFO, EVENT_INFO_COLUMNS, type EventInfo } from "./event-info";
import type { createClient } from "./supabase/server";

/**
 * 서버에서 행사 정보를 읽는다. 로그인하지 않아도 읽을 수 있다.
 * 부가 정보라서 실패해도 게임 화면은 열리도록 빈 값을 돌려준다.
 * 0011 마이그레이션 전에는 entry_open 열이 없으므로 그 열 없이 다시 읽고 "닫힘"으로 본다.
 */
export async function loadEventInfo(supabase: Awaited<ReturnType<typeof createClient>>) {
  const full = await supabase.from("event_info").select(EVENT_INFO_COLUMNS).maybeSingle<EventInfo>();
  if (!full.error) return full.data ?? EMPTY_EVENT_INFO;

  const legacy = await supabase
    .from("event_info")
    .select(EVENT_INFO_COLUMNS.replace(", entry_open", ""))
    .maybeSingle<Omit<EventInfo, "entry_open">>();
  if (legacy.error) {
    console.error("event_info를 읽지 못했습니다:", legacy.error.message);
    return EMPTY_EVENT_INFO;
  }
  return legacy.data ? { ...legacy.data, entry_open: false } : EMPTY_EVENT_INFO;
}
