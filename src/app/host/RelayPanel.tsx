"use client";

import { useCallback, useEffect, useState } from "react";
import { useTeams } from "@/components/TeamsProvider";
import { useRelay } from "@/hooks/useRelay";
import { RESULT_LABEL } from "@/lib/relay";
import { createClient } from "@/lib/supabase/client";
import type { RelayResult, RelayTeamSummary } from "@/lib/types";
import { ERRORS, reportError } from "./errors";
import { useHostRun, type Run } from "./run";

type Difficulty = "easy" | "normal";
const DIFFICULTY: Record<Difficulty, string> = { easy: "쉬움", normal: "보통" };

type Settings = {
  draw_seconds: number;
  answer_seconds: number;
  rounds_per_team: number;
  points: number;
  round_difficulty: Difficulty[];
};
type Overview = {
  settings: Settings;
  teams: RelayTeamSummary[];
  words: { easy_total: number; easy_left: number; normal_total: number; normal_left: number };
};
type Word = { id: string; word: string; difficulty: Difficulty; used: boolean };

const card = "space-y-3 rounded-3xl surface p-8";
const btn = "min-h-16 rounded-2xl py-3 text-xl font-bold transition active:scale-96 disabled:opacity-30";

/** 릴레이 그림 퀴즈 진행: 팀 선택 → 추첨 → 시작 → 판정, 그리고 단어·설정 관리 */
export default function RelayPanel({
  stageVersion,
  live,
  busy,
  run,
  failed,
  online,
}: {
  stageVersion: number;
  live: boolean;
  ended: boolean;
  busy: boolean;
  run: Run;
  /** 마지막 실패의 원래 오류 문구 (useHostRun) */
  failed: string;
  /** 접속 중인 사용자 id. HostPanel이 한 번만 구독해서 넘긴다. */
  online: string[];
}) {
  const teams = useTeams();
  // 접속 인원이 부족해 실패한 추첨. 호스트가 경고를 보고 "팀원 전체로 진행"을 누르면 접속 목록 없이 다시 부른다.
  const [lastDraw, setLastDraw] = useState<{ fn: string; args: Record<string, unknown> } | null>(null);
  const { round, step, serverNow, reload } = useRelay({ watch: true, version: stageVersion });
  const [overview, setOverview] = useState<Overview | null>(null);
  const [secret, setSecret] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    const { data } = await createClient().rpc("host_rr_overview");
    if (data) setOverview(data as Overview);
  }, []);

  const roundId = round?.round_id;
  const version = round?.version;
  useEffect(() => {
    const first = setTimeout(loadOverview, 0);
    const poll = setInterval(loadOverview, 4000);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
    };
  }, [loadOverview, version, stageVersion]);

  // 제시어는 호스트 전용 함수로만 읽는다.
  useEffect(() => {
    if (!roundId) return;
    let active = true;
    void createClient()
      .rpc("host_rr_secret")
      .then(({ data }) => {
        if (active) setSecret((data as { word: string } | null)?.word ?? null);
      });
    return () => {
      active = false;
    };
  }, [roundId, version]);

  /** 실행한 뒤 라운드와 현황을 바로 다시 읽는다. */
  const act = async (fn: string, args?: Record<string, unknown>) => {
    const ok = await run(fn, args);
    await Promise.all([reload(), loadOverview()]);
    return ok;
  };

  const active = !!round && round.status !== "done";
  const rounds = overview?.settings.rounds_per_team ?? 0;
  const points = overview?.settings.points ?? 25;
  const announced = !!round?.announce_at && serverNow >= Date.parse(round.announce_at);

  async function draw(fn: string, args: Record<string, unknown>) {
    setLastDraw({ fn, args });
    await act(fn, { ...args, p_online: online });
  }
  const short = !!lastDraw && failed.includes("NOT_ENOUGH_PLAYERS");

  async function prepare(team: string) {
    await draw("host_rr_prepare", { p_team: team });
  }

  async function judge(result: RelayResult) {
    if (!round) return;
    if (result === "skipped" && !window.confirm("건너뜁니다. 점수 없이 이 라운드를 횟수에서 제외하고, 같은 팀이 새 단어로 다시 합니다. 계속할까요?"))
      return;
    if (result === "foul" && !window.confirm("반칙(글자·숫자를 씀)으로 처리합니다. 이번 라운드는 0점입니다. 계속할까요?"))
      return;
    await act("host_rr_judge", { p_round_id: round.round_id, p_result: result });
  }

  return (
    <section className="space-y-4" aria-label="릴레이 그림 퀴즈">
      <div className={card}>
        <h2 className="text-2xl font-bold">릴레이 그림 퀴즈 · 팀 선택</h2>
        <p className="rounded-xl border border-danger-line/60 bg-danger-fill/10 px-3 py-2 text-sm text-danger">
          이 화면에는 제시어가 보입니다. 프로젝터에 띄우지 마세요.
        </p>
        {!live && <p className="text-sm text-gold">먼저 위의 “게임 시작”을 눌러 주세요.</p>}
        <ul className="grid grid-cols-2 gap-2">
          {(overview?.teams ?? []).map((t) => {
            const finished = t.done >= rounds;
            return (
              <li key={t.team}>
                <button
                  disabled={busy || !live || active || finished}
                  onClick={() => prepare(t.team)}
                  className={`${btn} w-full border-2 px-2 ${teams[t.team].border} ${teams[t.team].text}`}
                >
                  <span className="block truncate">{teams[t.team].name}</span>
                  <span className="block text-sm font-normal text-white/70">
                    {finished ? "모두 마침" : `${t.done}/${rounds}라운드`} · 정답 {t.correct} · {t.points}점
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-white/65">
          팀을 누르면 그 팀의 접속 중인 팀원({online.length}명 접속)으로 정답자와 그리기 순서를 추첨합니다.
        </p>
        {short && lastDraw && (
          <div role="alert" className="space-y-2 rounded-xl border border-gold/60 bg-gold/10 p-3">
            <p className="text-gold">
              접속이 확인된 팀원이 2명 미만입니다. 휴대폰 화면이 꺼져 있을 수 있습니다. 팀원이 모두 있다면 그대로 진행하세요.
            </p>
            <button
              disabled={busy}
              className={`${btn} w-full bg-gold text-ink`}
              onClick={() => act(lastDraw.fn, { ...lastDraw.args, p_online: null })}
            >
              접속 확인 없이 팀원 전체로 진행
            </button>
          </div>
        )}
      </div>

      {round && (
        <div className={card} aria-live="polite">
          <h2 className="text-2xl font-bold">
            <span className={teams[round.team].text}>{teams[round.team].name}</span> · {round.round_no}/{rounds}라운드
            <span className="ml-2 text-sm font-normal text-white/70">
              {round.status === "ready" ? "준비" : round.status === "running" ? "진행 중" : "판정 끝"}
            </span>
          </h2>

          <p className="rounded-xl border border-gold/60 bg-gold/10 py-3 text-center text-lg">
            제시어 <strong className="ml-1 text-3xl text-gold">{secret ?? "…"}</strong>
          </p>
          <p>
            정답자 <strong className="text-gold">{round.guesser?.name ?? "-"}</strong>
          </p>
          <ol className="space-y-1">
            {round.turns.map((t) => {
              const now = step?.step === "drawing" && step.turn.seq === t.seq;
              return (
                <li
                  key={t.seq}
                  className={`rounded-xl px-3 py-2 ${now ? "bg-gold font-bold text-ink" : "bg-white/10"} ${
                    t.status === "skipped" ? "line-through opacity-50" : ""
                  }`}
                >
                  {t.seq}번 · {t.name ?? "참가자"}
                  {now && step.step === "drawing" && (
                    <span className="float-right tabular-nums">{Math.max(Math.ceil(step.leftMs / 1000), 0)}초</span>
                  )}
                </li>
              );
            })}
          </ol>

          {round.status === "ready" && (
            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={busy}
                className={`${btn} bg-white/10`}
                onClick={() => draw("host_rr_redraw", { p_round_id: round.round_id })}
              >
                다시 추첨
              </button>
              <button
                disabled={busy}
                className={`${btn} bg-white/10`}
                onClick={() => act("host_rr_other_word", { p_round_id: round.round_id })}
              >
                다른 단어
              </button>
              <button
                disabled={busy || !announced}
                className={`${btn} col-span-2 bg-brand text-lg`}
                onClick={() => act("host_rr_start", { p_round_id: round.round_id })}
              >
                {announced ? "그리기 시작" : "정답자 발표 중…"}
              </button>
              <button
                disabled={busy}
                className={`${btn} col-span-2 border border-white/20 text-white/70`}
                onClick={() => judge("skipped")}
              >
                이 라운드 취소
              </button>
            </div>
          )}

          {round.status === "running" && (
            <>
              <p className="text-center text-lg font-bold text-gold">
                {step?.step === "countdown" && `곧 시작 ${step.secondsLeft}`}
                {step?.step === "drawing" && `${step.turn.seq}/${step.total}번째 그리는 중`}
                {step?.step === "answering" && `정답 답변 ${Math.max(Math.ceil(step.leftMs / 1000), 0)}초`}
                {step?.step === "judging" && "판정해 주세요"}
              </p>
              <div className="grid grid-cols-2 gap-2" aria-label="힌트 공개">
                <button
                  disabled={busy || round.hint_level >= 1}
                  className={`${btn} border border-gold/60 text-gold`}
                  onClick={() => act("host_rr_hint", { p_round_id: round.round_id, p_level: 1 })}
                >
                  {round.hint_level >= 1 ? "✓ 1단계 공개됨" : "1단계 · 글자 수"}
                </button>
                <button
                  disabled={busy || round.hint_level !== 1}
                  className={`${btn} border border-gold/60 text-gold`}
                  onClick={() => {
                    if (window.confirm(`첫 글자까지 공개합니다. 맞혀도 정답 점수는 절반(${Math.floor(points / 2)}점)입니다. 계속할까요?`))
                      void act("host_rr_hint", { p_round_id: round.round_id, p_level: 2 });
                  }}
                >
                  {round.hint_level >= 2 ? "✓ 2단계 공개됨" : `2단계 · 첫 글자 (-${points - Math.floor(points / 2)})`}
                </button>
              </div>
              <button
                disabled={busy || step?.step !== "drawing"}
                className={`${btn} w-full bg-white/10`}
                onClick={() => act("host_rr_skip_turn", { p_round_id: round.round_id })}
              >
                다음 사람으로 넘기기 (접속이 끊겼을 때)
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button disabled={busy} className={`${btn} bg-success-fill text-ink`} onClick={() => judge("correct")}>
                  정답 (+{round.hint_level >= 2 ? Math.floor(points / 2) : points})
                </button>
                <button disabled={busy} className={`${btn} bg-danger-fill`} onClick={() => judge("wrong")}>
                  오답
                </button>
                <button disabled={busy} className={`${btn} border border-danger-line text-danger`} onClick={() => judge("foul")}>
                  반칙 (0점)
                </button>
                <button disabled={busy} className={`${btn} border border-white/30 text-white/80`} onClick={() => judge("skipped")}>
                  건너뛰기
                </button>
              </div>
            </>
          )}

          {round.status === "done" && round.result && (
            <p className="text-center text-lg font-bold text-gold">
              {RESULT_LABEL[round.result]} {round.points > 0 && `+${round.points}점`} · 다음 팀을 선택하세요.
            </p>
          )}
        </div>
      )}

    </section>
  );
}

/** 게임 설정 탭: 릴레이 설정(시간·라운드·점수·난이도)과 제시어 관리 */
export function RelaySetup() {
  const { round } = useRelay({ watch: true, version: 0 });
  const { run, busy, message } = useHostRun();
  const [overview, setOverview] = useState<Overview | null>(null);

  const load = useCallback(async () => {
    const { data } = await createClient().rpc("host_rr_overview");
    if (data) setOverview(data as Overview);
  }, []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const poll = setInterval(load, 4000);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
    };
  }, [load]);

  const act = async (fn: string, args?: Record<string, unknown>) => {
    const ok = await run(fn, args);
    await load();
    return ok;
  };
  const active = !!round && round.status !== "done";

  return (
    <div className="space-y-10">
      {message && <p role="status" className="text-gold">{message}</p>}
      {overview && <RelaySettings overview={overview} busy={busy} locked={active} run={act} />}
      <RelayWords overview={overview} busy={busy} refresh={load} />
    </div>
  );
}

/** 시간·라운드 수·점수·차수별 난이도 */
function RelaySettings({
  overview,
  busy,
  locked,
  run,
}: {
  overview: Overview;
  busy: boolean;
  locked: boolean;
  run: (fn: string, args?: Record<string, unknown>) => Promise<boolean>;
}) {
  const s = overview.settings;
  const [draft, setDraft] = useState<{ draw: string; answer: string; rounds: string; points: string; diff: Difficulty[] } | null>(null);
  const rounds = Number(draft?.rounds ?? s.rounds_per_team);
  const diffOf = (i: number) => (draft?.diff ?? s.round_difficulty)[i] ?? (draft?.diff ?? s.round_difficulty).at(-1) ?? "easy";
  const v = draft ?? {
    draw: String(s.draw_seconds),
    answer: String(s.answer_seconds),
    rounds: String(s.rounds_per_team),
    points: String(s.points),
    diff: s.round_difficulty,
  };
  const input = "mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-3 font-bold outline-none focus:border-gold";
  const set = (patch: Partial<typeof v>) => setDraft({ ...v, ...patch });
  // 서버 함수는 정수만 받는다. 7.5 같은 값은 여기서 막는다.
  const between = (value: string | number, min: number, max: number) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= min && n <= max;
  };
  const valid = between(v.draw, 3, 60) && between(v.answer, 3, 60) && between(rounds, 1, 10) && between(v.points, 0, 1000);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    const diff = Array.from({ length: rounds }, (_, i) => diffOf(i));
    const ok = await run("host_rr_set_settings", {
      p_draw: Number(v.draw),
      p_answer: Number(v.answer),
      p_rounds: rounds,
      p_points: Number(v.points),
      p_difficulty: diff,
    });
    if (ok) setDraft(null);
  }

  return (
    <form onSubmit={save} className={card}>
      <h2 className="text-2xl font-bold">릴레이 설정</h2>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label>
          <span className="text-white/70">1인당 그리기 (초)</span>
          <input type="number" min={3} max={60} className={input} value={v.draw} onChange={(e) => set({ draw: e.target.value })} />
        </label>
        <label>
          <span className="text-white/70">정답 답변 시간 (초)</span>
          <input type="number" min={3} max={60} className={input} value={v.answer} onChange={(e) => set({ answer: e.target.value })} />
        </label>
        <label>
          <span className="text-white/70">팀당 라운드 수</span>
          <input type="number" min={1} max={10} className={input} value={v.rounds} onChange={(e) => set({ rounds: e.target.value })} />
        </label>
        <label>
          <span className="text-white/70">정답 점수</span>
          <input type="number" min={0} max={1000} className={input} value={v.points} onChange={(e) => set({ points: e.target.value })} />
        </label>
      </div>
      <fieldset className="space-y-2 text-sm">
        <legend className="text-white/70">차수별 난이도 (같은 차수는 모든 팀이 같은 난이도)</legend>
        {Array.from({ length: Math.min(Math.max(rounds || 1, 1), 10) }, (_, i) => (
          <label key={i} className="flex items-center justify-between gap-3">
            <span>{i + 1}차수</span>
            <select
              value={diffOf(i)}
              onChange={(e) => {
                const next = Array.from({ length: Math.max(rounds, 1) }, (_, j) => diffOf(j));
                next[i] = e.target.value as Difficulty;
                set({ diff: next });
              }}
              className="rounded-xl border border-white/20 bg-navy px-3 py-2 font-bold"
            >
              {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY[d]}
                </option>
              ))}
            </select>
          </label>
        ))}
      </fieldset>
      <button disabled={busy || locked || !valid || !draft} className={`${btn} w-full bg-brand`}>
        설정 저장
      </button>
      {draft && !valid && (
        <p role="status" className="text-sm text-danger">
          {ERRORS.INVALID_SETTINGS} 소수점 없이 입력해 주세요.
        </p>
      )}
      {locked && <p className="text-xs text-white/65">라운드가 진행 중일 때는 판정 후에 저장하세요.</p>}
    </form>
  );
}

/** 단어 추가(여러 줄 붙여넣기)·삭제·난이도 */
function RelayWords({ overview, busy, refresh }: { overview: Overview | null; busy: boolean; refresh: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState<Word[]>([]);
  const [text, setText] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const { data } = await createClient().rpc("host_rr_words");
    if (data) setWords(data as Word[]);
  }, []);

  useEffect(() => {
    if (!open) return;
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [open, load, overview?.words.easy_total, overview?.words.normal_total]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    // 한 줄에 하나씩. 속담에는 쉼표가 들어 있을 수 있으므로 줄바꿈으로만 나누고, 띄어쓰기는 그대로 둔다.
    const list = text.split(/\r?\n/).map((w) => w.trim()).filter(Boolean);
    if (list.length === 0) return;
    const { data, error } = await createClient().rpc("host_rr_add_words", { p_words: list, p_difficulty: difficulty });
    if (error) {
      setNote(reportError("host_rr_add_words", error, { INVALID_WORDS: "등록하지 못했습니다. 제시어는 1~40자, 한 번에 500줄까지입니다." }));
      return;
    }
    setNote(`${data}개를 등록했습니다.${Number(data) < list.length ? ` (중복·잘못된 ${list.length - Number(data)}개 제외)` : ""}`);
    setText("");
    await Promise.all([load(), refresh()]);
  }

  const w = overview?.words;
  return (
    <section className={card}>
      <button className="flex w-full items-center justify-between font-bold" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>단어 관리</span>
        <span className="text-sm font-normal text-white/70">
          {w ? `쉬움 ${w.easy_left}/${w.easy_total} · 보통 ${w.normal_left}/${w.normal_total} 남음` : ""} {open ? "▲" : "▼"}
        </span>
      </button>
      {open && (
        <>
          <form onSubmit={add} className="space-y-2">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              placeholder={"한 줄에 하나씩 붙여넣기 (띄어쓰기 그대로 저장)\n예) 고래 싸움에 새우 등 터진다\n소 잃고 외양간 고친다"}
              className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 outline-none focus:border-gold"
            />
            <div className="flex gap-2">
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="rounded-xl border border-white/20 bg-navy px-3 py-2 font-bold"
                aria-label="난이도"
              >
                {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
                  <option key={d} value={d}>
                    {DIFFICULTY[d]}
                  </option>
                ))}
              </select>
              <button disabled={busy || !text.trim()} className={`${btn} flex-1 bg-brand`}>
                일괄 등록
              </button>
            </div>
            {note && (
              <p role="status" className="text-sm text-gold">
                {note}
              </p>
            )}
          </form>
          <ul className="max-h-72 divide-y divide-white/10 overflow-y-auto text-sm">
            {words.map((word) => (
              <li key={word.id} className="flex items-center justify-between gap-2 py-2">
                <span className={word.used ? "text-white/55 line-through" : ""}>
                  {word.word} <span className="text-xs text-white/65">{DIFFICULTY[word.difficulty]}</span>
                  {word.used && <span className="ml-1 text-xs text-white/55">사용함</span>}
                </span>
                <span className="flex shrink-0 gap-2">
                  <button
                    className="rounded-lg border border-white/20 px-2 py-1"
                    disabled={busy}
                    onClick={async () => {
                      const { error } = await createClient().rpc("host_rr_set_difficulty", {
                        p_id: word.id,
                        p_difficulty: word.difficulty === "easy" ? "normal" : "easy",
                      });
                      if (error) setNote(reportError("host_rr_set_difficulty", error));
                      await Promise.all([load(), refresh()]);
                    }}
                  >
                    {word.difficulty === "easy" ? "→ 보통" : "→ 쉬움"}
                  </button>
                  <button
                    className="rounded-lg border border-danger-line/60 px-2 py-1 text-danger disabled:opacity-30"
                    disabled={busy || word.used}
                    onClick={async () => {
                      const { error } = await createClient().rpc("host_rr_delete_word", { p_id: word.id });
                      setNote(error ? reportError("host_rr_delete_word", error) : `“${word.word}”을(를) 지웠습니다.`);
                      await Promise.all([load(), refresh()]);
                    }}
                  >
                    삭제
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
