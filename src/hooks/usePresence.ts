"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TeamUser } from "@/lib/types";

/** 하트비트 주기. 서버는 마지막 접속이 30초 안이면 접속 중으로 본다. (0018) */
const BEAT_MS = 15_000;
const POLL_MS = 5_000;

/**
 * 로그인한 화면: 15초마다 서버에 마지막 접속 시각을 남긴다. 화면이 다시 보이면 바로 남긴다.
 * 화면이 숨겨져 있는 동안(다른 앱·화면 꺼짐)은 보내지 않으므로 30초 뒤 접속 중에서 빠진다.
 */
export function useTrackPresence() {
  useEffect(() => {
    // 실패해도 다음 주기에 다시 보낸다.
    const beat = () => {
      if (document.visibilityState === "visible") void createClient().rpc("touch_seen");
    };
    beat();
    const timer = setInterval(beat, BEAT_MS);
    document.addEventListener("visibilitychange", beat);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, []);
}

/**
 * 사회자 화면: 가입자 목록과 접속 상태를 5초마다 읽는다.
 * online은 접속 중인 참가자(호스트·관리자 제외)의 id, connected는 마지막 읽기가 성공했는지.
 */
export function useOnlineUsers() {
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error } = await createClient().rpc("admin_users");
      if (!active) return;
      if (data) setUsers(data as TeamUser[]);
      setError(error ? `참가자 목록을 불러오지 못했습니다. (코드 ${error.code || "없음"})` : "");
    };
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const online = users.filter((u) => u.online && !u.is_admin).map((u) => u.user_id);
  return { users, online, connected: !error, error };
}

export type Presence = ReturnType<typeof useOnlineUsers>;
