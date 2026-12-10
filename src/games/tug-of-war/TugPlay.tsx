"use client";

import { useEffect, useRef, useState } from "react";
import TeamScores from "@/components/TeamScores";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import TugBracket from "@/components/TugBracket";
import TugScene from "@/components/TugScene";
import { useTeamScores } from "@/hooks/useTeamScores";
import { useTugBracket } from "@/hooks/useTugBracket";
import { useTug } from "@/hooks/useTug";
import { createClient } from "@/lib/supabase/client";
import { MATCH_LABEL, addTap, emptyBuckets, mergeBuckets, sum, tugResult, tugStep } from "@/lib/tug";
import type { Team } from "@/lib/types";
import TugPad, { type PadView } from "./TugPad";

/** 탭을 모아 보내는 간격. 마지막 탭이 반영되려면 판정 여유(GRACE_MS, 1초)보다 짧아야 한다. */
const SEND_MS = 600;

type Local = { roundId: string; buckets: number[]; dirty: boolean };

type Props = {
  team: Team;
  version: number;
  /** 사회자가 게임을 종료했는지 */
  ended: boolean;
  /** 공개된 승리 팀 */
  winner: Team | null;
};

/** 휴대폰 줄다리기: 누른 횟수를 모아 주기적으로 보내고, 끝나면 결과를 보여 준다. */
export default function TugPlay({ team, version, ended, winner }: Props) {
  const { round, step, offset, loaded } = useTug({ version, team });
  const scores = useTeamScores(version);
  const teams = useTeams();
  const { list: teamList } = useTeamBook();
  const bracket = useTugBracket(version);
  // 지금 경기에 나오는 두 팀만 누를 수 있다. 나머지는 응원한다.
  const inMatch = !round || team === round.team_a || team === round.team_b;
  const [mine, setMine] = useState({ roundId: "", taps: 0 });
  const localRef = useRef<Local>({ roundId: "", buckets: [], dirty: false });

  const roundId = round?.status === "running" && inMatch ? round.round_id : undefined;

  // 참여 등록 후 모인 탭을 보낸다. 실패하면 다음 주기에 같은 누적값을 다시 보낸다.
  useEffect(() => {
    if (!roundId) return;
    let joined = false;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      const supabase = createClient();
      if (!joined) {
        const { error } = await supabase.rpc("tug_join", { p_round_id: roundId });
        joined = !error;
      }
      const local = localRef.current;
      if (joined && local.roundId === roundId && local.dirty) {
        local.dirty = false;
        const { error } = await supabase.rpc("tug_submit", { p_round_id: roundId, p_buckets: [...local.buckets] });
        if (error) local.dirty = true;
      }
      busy = false;
    };
    void tick();
    const timer = setInterval(tick, SEND_MS);
    return () => clearInterval(timer);
  }, [roundId]);

  // 진행 중 화면이 꺼지지 않게 한다. (지원하는 기기만)
  useEffect(() => {
    if (!roundId) return;
    const lock = navigator.wakeLock?.request("screen").catch(() => null);
    return () => void lock?.then((l) => l?.release());
  }, [roundId]);

  function tap() {
    if (!round || round.status !== "running" || offset === null || !inMatch) return;
    const now = tugStep(round, Date.now() + offset);
    if (now.step !== "running") return;
    if (localRef.current.roundId !== round.round_id) {
      localRef.current = { roundId: round.round_id, buckets: emptyBuckets(round.duration_s), dirty: false };
    }
    const local = localRef.current;
    // 새로고침했다면 서버에 저장된 값에서 이어 간다.
    local.buckets = mergeBuckets(local.buckets, round.my_buckets);
    if (!addTap(local.buckets, now.bucket, round.max_taps_per_sec)) return;
    local.dirty = true;
    setMine({ roundId: round.round_id, taps: sum(local.buckets) });
  }

  // 끝난 뒤에는 서버가 인정한 횟수를 보여 준다.
  const saved = sum(round?.my_buckets ?? []);
  const taps =
    round?.status === "done" ? saved : Math.max(mine.roundId === round?.round_id ? mine.taps : 0, saved);

  if (round?.status === "running" && !inMatch) {
    return (
      // 연타 화면(TugPad)과 같은 틀: 위 3칸(우리 팀 · 경기 · 역할), 가운데 큰 장면
      <main className="mx-auto flex min-h-[calc(100dvh-3.5rem)] max-w-xl flex-col items-center gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <h1 className="sr-only">
          응원 중: {teams[round.team_a].name} 대 {teams[round.team_b].name}
        </h1>
        <div className="grid w-full grid-cols-3 items-end text-center">
          <p className={`text-2xl font-bold wrap-anywhere ${teams[team].text}`}>{teams[team].name}</p>
          <p>
            <span className="block text-sm text-white/70">경기</span>
            <span className="text-2xl font-bold">{round.match_slot ? MATCH_LABEL[round.match_slot] : "–"}</span>
          </p>
          <p>
            <span className="block text-sm text-white/70">우리 팀은</span>
            <span className="text-2xl font-bold text-gold">응원</span>
          </p>
        </div>
        <div className="flex w-full flex-1 items-center">
          <TugScene round={round} step={step} loaded={loaded} winner={null} />
        </div>
        <TugBracket bracket={bracket} compact />
      </main>
    );
  }

  let view: PadView = { mode: "waiting" };
  if (round?.status === "done" || winner || (ended && loaded)) {
    view = { mode: "done", ...tugResult(team, round, winner, Object.fromEntries(teamList.map((t) => [t.id, t.name]))) };
  } else if (step?.step === "countdown") {
    view = { mode: "countdown", count: step.count };
  } else if (step?.step === "running") {
    view = { mode: "running", left: Math.ceil(step.leftMs / 1000) };
  } else if (step) {
    view = { mode: "closing" };
  }

  return (
    <TugPad team={team} taps={taps} view={view} onTap={tap}>
      {view.mode === "done" && (
        <>
          <TugBracket bracket={bracket} compact />
          <TeamScores scores={scores} />
        </>
      )}
    </TugPad>
  );
}
