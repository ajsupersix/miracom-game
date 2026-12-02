"use client";

import { useCallback, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ERRORS } from "./errors";

export type Run = (fn: string, args?: Record<string, unknown>) => Promise<boolean>;

/** 호스트 RPC 실행기. 실행 중 상태(busy)와 오류 문구(message)를 함께 관리한다. 상태 자체는 DB/Realtime이 기준이다. */
export function useHostRun(after?: () => Promise<unknown> | unknown) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const run: Run = useCallback(
    async (fn, args) => {
      setBusy(true);
      setMessage("");
      const { error } = await createClient().rpc(fn, args);
      if (error) {
        const code = Object.keys(ERRORS).find((c) => error.message.includes(c));
        setMessage(code ? ERRORS[code] : "처리하지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.");
      }
      await after?.();
      setBusy(false);
      return !error;
    },
    [after],
  );

  return { run, busy, message, setMessage };
}
