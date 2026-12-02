"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { joinSharedChannel } from "@/lib/supabase/shared-channel";
import { GRACE_MS, tugStep } from "@/lib/tug";
import type { Team, TugState, TugTotals } from "@/lib/types";

/** 왕복 시간이 가장 짧았던 측정으로 서버 시각과 기기 시각의 차이를 구한다. */
function useServerOffset() {
  const [offset, setOffset] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      let best = Infinity;
      for (let i = 0; active && i < 5; i++) {
        const sent = Date.now();
        const { data } = await createClient().rpc("server_now");
        const received = Date.now();
        if (active && data && received - sent < best) {
          best = received - sent;
          setOffset(Date.parse(data as string) - (sent + received) / 2);
        }
      }
      // 모두 실패하면 기기 시각을 쓴다.
      if (active) setOffset((value) => value ?? 0);
    })();
    return () => {
      active = false;
    };
  }, []);

  return offset;
}

type Options = {
  version: number;
  /** 대형 화면·사회자: 합계 방송을 구독하고 1초마다 조회한다. */
  watch?: boolean;
  /** 내 팀. 지금 경기에 나오지 않는 팀이면 응원하는 쪽이므로 watch처럼 실시간으로 따라간다. */
  team?: Team;
};

/** 현재 판의 상태와 서버 시각 기준 진행 구간. 마감 후에는 집계를 요청한다. */
export function useTug({ version, watch = false, team }: Options) {
  const offset = useServerOffset();
  const [round, setRound] = useState<TugState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const spectating = !!team && !!round && team !== round.team_a && team !== round.team_b;
  const live = watch || spectating;

  useEffect(() => {
    let active = true;
    let latest = 0;
    const load = async () => {
      const request = ++latest;
      const { data, error } = await createClient().rpc("tug_state");
      if (!active || error || request !== latest) return;
      setRound(data as TugState | null);
      setLoaded(true);
    };
    void load();
    // 휴대폰은 상태 변경을 놓친 경우에 대비해 드물게만 조회한다.
    const poll = setInterval(load, live ? 1000 : 4000);
    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [version, live]);

  useEffect(() => {
    if (!live) return;
    return joinSharedChannel("tug", { config: { private: true } }, (channel) => {
      channel
        .on("broadcast", { event: "totals" }, ({ payload }) => {
          const totals = payload as TugTotals;
          setRound((prev) => {
            if (!prev || prev.round_id !== totals.round_id) return prev;
            // 탭 수는 줄지 않으므로 순서가 뒤바뀐 방송은 버린다.
            const older = totals.a_taps + totals.b_taps < prev.a_taps + prev.b_taps;
            return older ? prev : { ...prev, ...totals };
          });
        })
        .subscribe();
    });
  }, [live]);

  const running = round?.status === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [running]);

  // 대형 화면·사회자가 먼저 요청하고, 휴대폰은 둘 다 없을 때를 대비한다.
  const roundId = round?.round_id;
  const endsAt = round?.ends_at;
  useEffect(() => {
    if (!running || !roundId || !endsAt || offset === null) return;
    const delay = Date.parse(endsAt) + GRACE_MS + (watch ? 200 : 3000 + Math.random() * 2000) - (Date.now() + offset);
    let retry: ReturnType<typeof setInterval> | undefined;
    const finalize = () => void createClient().rpc("tug_finalize", { p_round_id: roundId });
    const timer = setTimeout(() => {
      finalize();
      retry = setInterval(finalize, 2000);
    }, Math.max(delay, 0));
    return () => {
      clearTimeout(timer);
      clearInterval(retry);
    };
  }, [running, roundId, endsAt, offset, watch]);

  const step = round && offset !== null ? tugStep(round, now + offset) : null;
  return { round, step, offset, loaded };
}
