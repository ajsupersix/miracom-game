/** 사회자가 입력하는 안내 문구 */
export type EventText = {
  welcome_message: string;
  event_at: string;
  venue: string;
  address: string;
  notes: string;
  naver_url: string;
  kakao_url: string;
  tmap_url: string;
};

/** event_info 행. entry_open은 사회자가 /host에서 여는 입장 상태다. (기본값 닫힘) */
export type EventInfo = EventText & { entry_open: boolean };

export const EVENT_INFO_COLUMNS =
  "welcome_message, event_at, venue, address, notes, naver_url, kakao_url, tmap_url, entry_open";

export const pickEventText = (row: EventText): EventText => ({
  welcome_message: row.welcome_message,
  event_at: row.event_at,
  venue: row.venue,
  address: row.address,
  notes: row.notes,
  naver_url: row.naver_url,
  kakao_url: row.kakao_url,
  tmap_url: row.tmap_url,
});

export const pickEventInfo = (row: EventInfo): EventInfo => ({
  entry_open: row.entry_open === true,
  welcome_message: row.welcome_message,
  event_at: row.event_at,
  venue: row.venue,
  address: row.address,
  notes: row.notes,
  naver_url: row.naver_url,
  kakao_url: row.kakao_url,
  tmap_url: row.tmap_url,
});

export const sameEventInfo = (a: EventInfo, b: EventInfo) =>
  (Object.keys(a) as (keyof EventInfo)[]).every((key) => a[key] === b[key]);

export const EMPTY_EVENT_INFO: EventInfo = {
  entry_open: false,
  welcome_message: "",
  event_at: "",
  venue: "",
  address: "",
  notes: "",
  naver_url: "",
  kakao_url: "",
  tmap_url: "",
};

/** 비어 있거나 https:// 로 시작하는 공백 없는 주소만 허용한다. (DB 제약과 같은 규칙) */
export const isHttpsUrl = (value: string) => value === "" || (/^https:\/\/\S+$/.test(value) && value.length <= 500);

/** 지도 앱 느낌의 색을 쓰되 공식 로고는 쓰지 않고 글자만 보여 준다. */
export const MAP_LINKS = [
  { key: "naver_url", label: "네이버지도", className: "bg-[#03c75a] text-white" },
  { key: "kakao_url", label: "카카오맵", className: "bg-[#fee500] text-[#191919]" },
  { key: "tmap_url", label: "티맵", className: "bg-[#3d5afe] text-white" },
] as const;
