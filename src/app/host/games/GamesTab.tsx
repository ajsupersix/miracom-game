"use client";

import { useState } from "react";
import { useEventState } from "@/hooks/useEventState";
import { QUICK_POINTS, QUICK_REASONS, signed } from "@/lib/bonus";
import type { EventState, Game } from "@/lib/types";
import type { Stage } from "../HostPanel";
import { RelaySetup } from "../RelayPanel";
import { useHostRun } from "../run";
import OfflineGamesSettings from "../OfflineGamesSettings";
import ScoringSettings from "../ScoringSettings";
import TugSettings from "../TugSettings";

const COMMON = "common";
const OFFLINE = "offline";

/** 게임별 설정 탭. 탭을 옮겨도 진행 중인 게임에는 영향이 없다. */
export default function GamesTab({ games, stages, initial }: { games: Game[]; stages: Stage[]; initial: EventState }) {
  const { state } = useEventState(initial);
  const { run, busy, message } = useHostRun();
  const [tab, setTab] = useState(games[0]?.id ?? COMMON);
  const game = games.find((g) => g.id === tab);
  const live = state.phase === "live";

  return (
    <main className="host-ui mx-auto max-w-[1760px] px-4 py-6 xl:px-20 xl:py-10 [&>*]:max-w-[1100px]">
      <h1 className="mb-8 text-[40px] font-bold">게임 설정</h1>
      <div role="tablist" aria-label="게임" className="mb-8 flex flex-wrap gap-2">
        {[...games.map((g) => ({ id: g.id, title: g.title })), { id: OFFLINE, title: "오프라인 게임" }, { id: COMMON, title: "공통" }].map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-14 rounded-2xl px-6 text-xl font-bold ${tab === t.id ? "bg-gold text-ink" : "border border-white/20 text-white/80"}`}
          >
            {t.title}
          </button>
        ))}
      </div>
      {message && (
        <p role="status" className="mb-4 text-gold">
          {message}
        </p>
      )}

      <div className="space-y-10">
        {game?.config.engine === "relay" && <RelaySetup />}
        {game?.config.engine === "tug" && (
          <>
            <TugSettings game={game} live={live} busy={busy} run={run} />
            <ScoringSettings busy={busy} run={run} only="tug" />
          </>
        )}
        {game && !game.config.engine && (
          <section className="space-y-3 rounded-3xl surface p-8">
            <h2 className="text-2xl font-bold">{game.title}</h2>
            <p className="text-white/70">{game.description}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-lg">
              <dt className="text-white/70">도전 횟수</dt>
              <dd className="font-bold">{game.max_attempts}회</dd>
              <dt className="text-white/70">모드</dt>
              <dd className="font-bold">{game.mode === "team" ? "팀전" : "개인전"}</dd>
            </dl>
            <p className="text-sm text-white/65">이 게임은 화면에서 바꿀 수 있는 설정이 없습니다. (배점은 공통 탭)</p>
          </section>
        )}

        {tab === OFFLINE && <OfflineGamesSettings />}

        {tab === COMMON && (
          <>
            <ScoringSettings busy={busy} run={run} only="individual" />
            <section className="space-y-3 rounded-3xl surface p-8">
              <h2 className="text-2xl font-bold">스테이지 순서</h2>
              <ol className="flex flex-wrap gap-2 text-lg">
                {stages.map((s, i) => (
                  <li key={s.id} className="rounded-full border border-white/20 px-4 py-1">
                    {i + 1}. {s.title}
                  </li>
                ))}
              </ol>
              <p className="text-sm text-white/65">진행 중에는 진행 탭에서 이전/다음으로 이동하세요.</p>
            </section>
            <section className="space-y-3 rounded-3xl surface p-8">
              <h2 className="text-2xl font-bold">응원 점수 빠른 버튼</h2>
              <p className="text-lg">점수 {QUICK_POINTS.map(signed).join(" · ")}</p>
              <p className="text-lg">사유 {QUICK_REASONS.join(" · ")}</p>
              <p className="text-sm text-white/65">진행 탭의 응원 점수에서 쓰는 목록입니다.</p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
