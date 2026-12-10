import type { RelayState, RelayStroke, RelayTurn } from "./types";

/** 캔버스는 4:3 고정이다. 선 좌표와 굵기는 모두 캔버스 크기 대비 비율이라 기기와 무관하게 같은 그림이 된다. */
export const CANVAS_RATIO = 4 / 3;
/** 연필 굵기: 캔버스 너비 대비 */
export const PEN_WIDTH = 0.008;
/** 그리는 중인 선을 모아서 보내는 간격(ms). Realtime 무료 한도(초당 100개)는 받는 화면 수만큼 곱해서 센다. */
export const FLUSH_MS = 300;
/** 진행 중인 그림을 DB에 스냅샷으로 저장하는 간격(ms). 새로 들어온 화면이 이어서 볼 수 있게 한다. */
export const SNAPSHOT_MS = 2000;

export type RelayStep =
  | { step: "idle" }
  /** 시작 전: 추첨·정답자 발표·순서 확인 */
  | { step: "ready" }
  | { step: "countdown"; secondsLeft: number }
  | { step: "drawing"; turn: RelayTurn; total: number; leftMs: number; durationMs: number }
  | { step: "answering"; leftMs: number; durationMs: number }
  /** 답변 시간이 끝나고 사회자의 판정을 기다린다. */
  | { step: "judging" }
  | { step: "done" };

const ms = (value: string | null) => (value ? Date.parse(value) : NaN);

/** 서버가 정한 시각표로 지금 어느 단계인지 계산한다. now는 서버 시각 기준이다. */
export function relayStep(round: RelayState | null, now: number): RelayStep {
  if (!round) return { step: "idle" };
  if (round.status === "done") return { step: "done" };
  if (round.status === "ready") return { step: "ready" };

  const first = ms(round.starts_at);
  if (now < first) return { step: "countdown", secondsLeft: Math.min(Math.ceil((first - now) / 1000), 3) };

  const turn = round.turns.find((t) => t.status === "planned" && ms(t.starts_at) <= now && now < ms(t.ends_at));
  if (turn) {
    return {
      step: "drawing",
      turn,
      total: round.turns.length,
      leftMs: ms(turn.ends_at) - now,
      durationMs: ms(turn.ends_at) - ms(turn.starts_at),
    };
  }
  const answerEnd = ms(round.answer_ends_at);
  if (now < answerEnd) {
    return { step: "answering", leftMs: answerEnd - now, durationMs: answerEnd - ms(round.answer_starts_at) };
  }
  return { step: "judging" };
}

/** 내 차례까지 남은 사람 수. 이미 지났거나 내 차례가 없으면 null */
export function turnsBefore(round: RelayState, userId: string, now: number): number | null {
  const mine = round.turns.find((t) => t.user_id === userId);
  if (!mine || mine.status === "skipped" || ms(mine.ends_at) <= now) return null;
  return round.turns.filter((t) => t.seq < mine.seq && t.status === "planned" && ms(t.ends_at) > now).length;
}

/** 지금 이 차례에 그림을 보낼 수 있는지(서버 검사와 같은 여유를 둔다) */
export function inTurnWindow(turn: RelayTurn | undefined, now: number, graceMs = 1500) {
  return !!turn && ms(turn.starts_at) - 500 <= now && now <= ms(turn.ends_at) + graceMs;
}

export const point = (x: number, y: number): [number, number] => [
  Math.round(Math.min(Math.max(x, 0), 1) * 10000) / 10000,
  Math.round(Math.min(Math.max(y, 0), 1) * 10000) / 10000,
];

/** 선 목록을 캔버스에 그린다. 앞사람의 그림 위에 이어서 쌓인다. */
export function drawStrokes(ctx: CanvasRenderingContext2D, width: number, height: number, strokes: RelayStroke[]) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#111111";
  ctx.fillStyle = "#111111";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const pen = Math.max(PEN_WIDTH * width, 2);
  ctx.lineWidth = pen;
  for (const stroke of strokes) {
    const pts = stroke.pts;
    if (pts.length === 0) continue;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0] * width, pts[0][1] * height, pen / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * width, pts[0][1] * height);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * width, pts[i][1] * height);
    ctx.stroke();
  }
}

/** 차례별로 흩어진 선을 그린 순서대로 한 줄로 합친다. */
export function flattenStrokes(bySeq: Record<number, RelayStroke[]>): RelayStroke[] {
  return Object.keys(bySeq)
    .map(Number)
    .sort((a, b) => a - b)
    .flatMap((seq) => bySeq[seq]);
}

export const pointCount = (strokes: RelayStroke[] | undefined) =>
  (strokes ?? []).reduce((sum, s) => sum + s.pts.length, 0);

/** 선에 점을 이어 붙인다. 같은 id가 이미 있으면 그 선에, 없으면 새 선으로 만든다. */
export function appendPoints(strokes: RelayStroke[], id: string, pts: [number, number][]): RelayStroke[] {
  const index = strokes.findIndex((s) => s.id === id);
  if (index === -1) return [...strokes, { id, pts }];
  const next = strokes.slice();
  next[index] = { id, pts: [...strokes[index].pts, ...pts] };
  return next;
}

export const RESULT_LABEL = { correct: "정답!", wrong: "오답", foul: "반칙", skipped: "건너뜀" } as const;
