import type { EventState, OfflineScore, TeamScore } from "./types";

/** 오프라인 게임 스테이지의 id는 "offline-<게임 id>"다. (0020 host_offline_add) */
export const offlineGameId = (state: Pick<EventState, "kind" | "stage_id">) =>
  state.kind === "offline" ? state.stage_id.slice("offline-".length) : null;

/** 순위별 점수. 동순위는 같은 점수, 표에 없는 순위는 0점. */
export const placePoints = (place: number, table: number[]) => table[place - 1] ?? 0;

/** 점수를 가린 동안 숫자 대신 보여 주는 글자 */
export const HIDDEN = "???";

/**
 * 점수 가리기 중이면 화면에서도 숫자를 지운다. 서버는 사회자에게는 숫자를 보내므로,
 * 사회자 계정으로 띄운 대시보드·리더보드도 가려지도록 화면 쪽에서 한 번 더 지운다. 순위(place)는 남긴다.
 */
export function maskScores<T extends TeamScore | OfflineScore>(rows: T[] | null, hidden: boolean | undefined): T[] | null {
  if (!rows || !hidden) return rows;
  return rows.map((row) => ("place" in row && "offline_game_id" in row ? { ...row, place: null, points: null } : { ...row, points: null }));
}
