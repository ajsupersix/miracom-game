"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { OfflineGame } from "@/lib/types";
import { useHostRun } from "./run";

const input = "w-full rounded-xl border border-white/20 bg-white/10 px-3 py-3 text-lg outline-none focus:border-gold";

/** 오프라인 게임 목록(진행 순서대로)과 순위별 점수 설정. 바꾸면 스테이지 순서에 바로 반영된다. */
export default function OfflineGamesSettings() {
  const router = useRouter();
  const [games, setGames] = useState<OfflineGame[] | null>(null);
  const [points, setPoints] = useState<string[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  // 바꿀 때마다 revision을 올려 다시 읽는다. 스테이지 순서는 다른 탭과 진행 화면도 쓰므로 서버 데이터도 새로 고친다.
  const [revision, setRevision] = useState(0);
  const after = useCallback(() => {
    setRevision((r) => r + 1);
    router.refresh();
  }, [router]);
  const { run, busy, message } = useHostRun(after);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    void Promise.all([
      supabase
        .from("stages")
        .select("offline_games(id, title, description)")
        .eq("kind", "offline")
        .order("sort_order")
        .returns<{ offline_games: OfflineGame }[]>(),
      supabase.from("event_settings").select("offline_placement_points").single<{ offline_placement_points: number[] }>(),
    ]).then(([stages, settings]) => {
      if (!active) return;
      setGames(stages.data?.map((s) => s.offline_games) ?? []);
      if (settings.data) setPoints(settings.data.offline_placement_points.map(String));
    });
    return () => {
      active = false;
    };
  }, [revision]);

  async function remove(game: OfflineGame) {
    if (!window.confirm(`「${game.title}」을(를) 삭제할까요? 스테이지에서도 빠집니다.`)) return;
    await run("host_offline_delete", { p_id: game.id });
  }

  if (!games) return null;

  return (
    <div className="space-y-10">
      <section className="space-y-4 rounded-3xl surface p-8" aria-labelledby="offline-list">
        <h2 id="offline-list" className="text-2xl font-bold">
          오프라인 게임 (진행 순서)
        </h2>
        <p className="text-white/70">릴레이 그림 퀴즈 뒤, 최종 결과 앞에 이 순서대로 스테이지가 놓입니다.</p>
        {message && (
          <p role="status" className="text-gold">
            {message}
          </p>
        )}
        {games.length === 0 && <p className="py-4 text-lg text-white/70">아직 등록한 오프라인 게임이 없습니다.</p>}
        <ol className="space-y-2">
          {games.map((game, i) =>
            editing === game.id ? (
              <li key={game.id}>
                <GameForm
                  initial={game}
                  busy={busy}
                  submitLabel="저장"
                  onCancel={() => setEditing(null)}
                  onSubmit={async (title, description) => {
                    if (await run("host_offline_update", { p_id: game.id, p_title: title, p_description: description })) setEditing(null);
                  }}
                />
              </li>
            ) : (
              <li key={game.id} className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-3">
                <span className="w-8 text-center text-xl font-bold tabular-nums text-white/70">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xl font-bold wrap-anywhere">{game.title}</p>
                  {game.description && <p className="text-white/70 wrap-anywhere">{game.description}</p>}
                </div>
                <button
                  className="btn btn-ghost min-h-12 px-3"
                  aria-label={`${game.title} 앞으로`}
                  disabled={busy || i === 0}
                  onClick={() => run("host_offline_move", { p_id: game.id, p_dir: -1 })}
                >
                  ▲
                </button>
                <button
                  className="btn btn-ghost min-h-12 px-3"
                  aria-label={`${game.title} 뒤로`}
                  disabled={busy || i === games.length - 1}
                  onClick={() => run("host_offline_move", { p_id: game.id, p_dir: 1 })}
                >
                  ▼
                </button>
                <button className="btn btn-ghost min-h-12 px-4" disabled={busy} onClick={() => setEditing(game.id)}>
                  수정
                </button>
                <button className="btn btn-ghost min-h-12 px-4 text-danger" disabled={busy} onClick={() => remove(game)}>
                  삭제
                </button>
              </li>
            ),
          )}
        </ol>
        <GameForm
          key={games.length}
          busy={busy}
          submitLabel="게임 추가"
          onSubmit={async (title, description) => {
            await run("host_offline_add", { p_title: title, p_description: description });
          }}
        />
      </section>

      {points && (
        <form
          className="space-y-3 rounded-3xl surface p-8"
          onSubmit={async (event) => {
            event.preventDefault();
            await run("host_set_offline_points", { p_points: points.map(Number) });
          }}
        >
          <h2 className="text-2xl font-bold">순위 입력 때 순위별 점수</h2>
          <p className="text-white/70">진행 화면에서 순위로 입력하면 이 점수가 자동으로 들어갑니다. 동순위는 같은 점수입니다.</p>
          <div className="grid grid-cols-4 gap-2">
            {points.map((value, i) => (
              <label key={i} className="block text-center">
                <span className="text-gold">{i + 1}위</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={999}
                  value={value}
                  onChange={(e) => setPoints(points.map((v, j) => (j === i ? e.target.value : v)))}
                  className={`${input} mt-1 font-bold`}
                />
              </label>
            ))}
          </div>
          <button
            disabled={busy || points.some((v) => v === "" || !Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 999)}
            className="btn btn-primary w-full"
          >
            저장
          </button>
        </form>
      )}
    </div>
  );
}

function GameForm({
  initial,
  busy,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: OfflineGame;
  busy: boolean;
  submitLabel: string;
  onSubmit: (title: string, description: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  return (
    <form
      className="grid gap-3 rounded-2xl border border-white/15 p-4 md:grid-cols-[1fr_2fr_auto]"
      onSubmit={async (event) => {
        event.preventDefault();
        await onSubmit(title.trim(), description.trim());
      }}
    >
      <label className="block">
        <span className="text-sm text-white/70">게임 이름 (20자)</span>
        <input className={input} value={title} maxLength={20} required onChange={(e) => setTitle(e.target.value)} placeholder="몸으로 말해요" />
      </label>
      <label className="block">
        <span className="text-sm text-white/70">짧은 설명 (60자, 선택)</span>
        <input className={input} value={description} maxLength={60} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <div className="flex items-end gap-2">
        <button className="btn btn-primary min-h-12 px-6" disabled={busy || !title.trim()}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost min-h-12 px-4" onClick={onCancel}>
            취소
          </button>
        )}
      </div>
    </form>
  );
}
