"use client";

import { useCallback, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { reportError } from "./errors";

export type Run = (fn: string, args?: Record<string, unknown>) => Promise<boolean>;

/** 호스트 RPC 실행기. 실행 중 상태(busy)와 오류 문구(message)를 함께 관리한다. 상태 자체는 DB/Realtime이 기준이다. */
export function useHostRun(after?: () => Promise<unknown> | unknown) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // 마지막 실패의 원래 오류 문구. 특정 오류(예: NOT_ENOUGH_PLAYERS)에 따라 다른 버튼을 보여 줄 때 쓴다.
  const [failed, setFailed] = useState("");

  const run: Run = useCallback(
    async (fn, args) => {
      setBusy(true);
      setMessage("");
      setFailed("");
      const { error } = await createClient().rpc(fn, args);
      if (error) {
        setMessage(reportError(fn, error));
        setFailed(error.message);
      }
      await after?.();
      setBusy(false);
      return !error;
    },
    [after],
  );

  return { run, busy, message, setMessage, failed };
}
