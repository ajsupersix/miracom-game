"use client";

import { useEffect, useRef, useState } from "react";
import TeamScores from "@/components/TeamScores";
import { useTeams } from "@/components/TeamsProvider";
import { useTeamScores } from "@/hooks/useTeamScores";
import { useTug } from "@/hooks/useTug";
import { createClient } from "@/lib/supabase/client";
import { addTap, emptyBuckets, mergeBuckets, sum, tugResult, tugStep } from "@/lib/tug";
import type { Team } from "@/lib/types";
import TugPad, { type PadView } from "./TugPad";

/** 탭을 모아 보내는 간격 */
const SEND_MS = 400;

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
  const { round, step, offset, loaded } = useTug({ version });
  const scores = useTeamScores(version);
  const teams = useTeams();
  const [mine, setMine] = useState({ roundId: "", taps: 0 });
  const localRef = useRef<Local>({ roundId: "", buckets: [], dirty: false });

  const roundId = round?.status === "running" ? round.round_id : undefined;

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
    if (!round || round.status !== "running" || offset === null) return;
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

  let view: PadView = { mode: "waiting" };
  if (round?.status === "done" || winner || (ended && loaded)) {
    view = { mode: "done", ...tugResult(team, round, winner, { A: teams.A.name, B: teams.B.name }) };
  } else if (step?.step === "countdown") {
    view = { mode: "countdown", count: step.count };
  } else if (step?.step === "running") {
    view = { mode: "running", left: Math.ceil(step.leftMs / 1000) };
  } else if (step) {
    view = { mode: "closing" };
  }

  return (
    <TugPad team={team} taps={taps} view={view} onTap={tap}>
      {view.mode === "done" && <TeamScores scores={scores} />}
    </TugPad>
  );
}
