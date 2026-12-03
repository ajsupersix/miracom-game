"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTeamBook, useTeams } from "@/components/TeamsProvider";
import { createClient } from "@/lib/supabase/client";
import type { Team, TeamUser } from "@/lib/types";
import { deleteParticipant } from "./admin/actions";

const METHOD = { email: "사전배정", self: "직접선택(이전)", admin: "관리자배정" };

/** 마지막 접속 시각을 "12초 전", "3분 전"처럼 읽기 쉽게 바꾼다. */
export function ago(iso: string | null | undefined) {
  if (!iso) return "접속 기록 없음";
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (seconds < 60) return `${seconds}초 전`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}분 전`;
  return `${Math.floor(minutes / 60)}시간 전`;
}

/** 접속 현황과 참가자 팀 배정. 팀은 호스트만 정한다. */
export default function Roster({ live }: { live: boolean }) {
  const teams = useTeams();
  const { ids: TEAM_IDS } = useTeamBook();
  const [removing, setRemoving] = useState<string | null>(null);
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [presenceOk, setPresenceOk] = useState(true);
  // 저장 중인 변경. 서버 응답 전에도 누른 팀이 선택된 것으로 보인다.
  const [saving, setSaving] = useState<Record<string, Team | null>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bulk, setBulk] = useState<{ busy: boolean; message: string; ok: boolean }>({ busy: false, message: "", ok: true });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const { data, error } = await createClient().rpc("admin_users");
    // 늦게 도착한 이전 목록이 방금 바꾼 팀을 되돌리지 않게 한다.
    if (data && request === latest.current) setUsers(data as TeamUser[]);
    setPresenceOk(!error);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 5000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, teams.revision]);

  // 호스트·관리자 계정은 배정 대상이 아니다. 미배정 참가자를 맨 위에 모은다.
  const players = users.filter((u) => !u.is_admin);
  const unassigned = players.filter((u) => u.team === null);
  const assigned = players
    .filter((u) => u.team !== null)
    .sort((a, b) => TEAM_IDS.indexOf(a.team!) - TEAM_IDS.indexOf(b.team!));
  // 접속 중 = 마지막 하트비트가 30초 안 (서버가 판정)
  const onlinePlayers = players.filter((u) => u.online);
  const connected = (team: Team | null) => onlinePlayers.filter((u) => u.team === team).length;
  const named = unassigned.filter((u) => u.display_name).length;

  async function move(user: TeamUser, team: Team | null) {
    // 정원은 참고용이다. 넘겨도 배정할 수 있지만 한 번 확인한다.
    if (
      team &&
      user.team !== team &&
      teams[team].members >= teams[team].capacity &&
      !window.confirm(`${teams[team].name}: 정원(${teams[team].capacity}명)이 찼습니다. 그래도 배정할까요?`)
    )
      return;
    const id = user.user_id;
    const without = <T,>(record: Record<string, T>) =>
      Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));
    setErrors(without);
    setSaving((prev) => ({ ...prev, [id]: team }));
    const { error } = await createClient().rpc("admin_set_member_team", { p_user_id: id, p_team: team });
    if (error) {
      setErrors((prev) => ({
        ...prev,
        [id]: error.message.includes("STAGE_LIVE")
          ? "게임 진행 중에는 팀을 옮길 수 없습니다."
          : error.message.includes("NOT_ADMIN")
            ? "관리자 권한이 없습니다."
            : `바꾸지 못했습니다. (${error.message})`,
      }));
    }
    await load();
    setSaving(without);
  }

  async function assignRest() {
    if (
      !window.confirm(
        `이름을 확인한 미배정 참가자 ${named}명을 인원이 적은 팀부터 고르게 무작위로 배정합니다.\n(정원은 참고용이라 넘을 수 있습니다.) 계속할까요?`,
      )
    )
      return;
    setBulk({ busy: true, message: "", ok: true });
    const { data, error } = await createClient().rpc("admin_assign_unassigned");
    await load();
    setBulk(
      error
        ? { busy: false, ok: false, message: error.message.includes("NOT_ADMIN") ? "관리자 권한이 없습니다." : `배정하지 못했습니다. (${error.message})` }
        : { busy: false, ok: true, message: `${data}명을 배정했습니다.` },
    );
  }

  async function remove(user: TeamUser) {
    const name = user.display_name ?? user.email ?? "이 참가자";
    if (!window.confirm(`${name}님의 계정과 기록을 삭제합니다. 되돌릴 수 없습니다. 계속할까요?`)) return;
    setRemoving(user.user_id);
    const result = await deleteParticipant(user.user_id);
    setRemoving(null);
    if (result.failed) setErrors((prev) => ({ ...prev, [user.user_id]: result.message }));
    await load();
  }

  const row = (u: TeamUser) => {
    const pending = Object.hasOwn(saving, u.user_id);
    const selected = pending ? saving[u.user_id] : u.team;
    const locked = live && u.team !== null;
    const name = u.display_name ?? "(이름 미확인)";
    const isOnline = !!u.online;
    return (
      <li key={u.user_id} className="space-y-2 py-3">
        <p className="flex items-center justify-between gap-2">
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              {/* 접속 상태는 색 점과 글자로 함께 보인다. (색만으로 구분하지 않는다) */}
              <span
                aria-hidden
                className={`size-2.5 shrink-0 rounded-full ${isOnline ? "bg-success-line" : "border-2 border-white/55"}`}
              />
              <span className="truncate font-bold">{name}</span>
              <span className={`shrink-0 text-xs ${isOnline ? "text-success" : "text-white/65"}`}>
                {isOnline ? "접속" : `끊김 · ${ago(u.last_seen_at)}`}
              </span>
            </span>
            <span className="block truncate text-xs text-white/65">{u.email ?? "이메일 없음"}</span>
          </span>
          <span className="shrink-0 text-right text-sm" role="status">
            {selected ? (
              <span className={`font-bold ${teams[selected].text}`}>{teams[selected].name}</span>
            ) : (
              <span className="text-white/70">미배정</span>
            )}
            <span className="block text-xs text-white/65">{pending ? "저장 중…" : u.method ? METHOD[u.method] : ""}</span>
          </span>
        </p>
        {/* 선택된 칸만 색으로 채운다. */}
        <div className="flex gap-2">
          <div role="radiogroup" aria-label={`${name} 팀`} className="grid flex-1 grid-cols-2 gap-1 rounded-2xl bg-white/5 p-1 sm:grid-cols-5">
            {[...TEAM_IDS, null].map((id) => {
              const on = selected === id;
              return (
                <button
                  key={id ?? "none"}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={pending || locked}
                  onClick={() => !on && move(u, id)}
                  className={`truncate rounded-xl border-2 px-2 py-2 text-sm font-bold transition disabled:cursor-not-allowed ${
                    on
                      ? `border-white text-white ${id ? teams[id].bg : "bg-neutral-500"}`
                      : `border-transparent text-white/70 ${locked ? "opacity-30" : "hover:bg-white/10"}`
                  }`}
                >
                  {on && "✓ "}
                  {id ? teams[id].name : "미배정"}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => remove(u)}
            disabled={removing !== null || live}
            title={live ? "게임 진행 중에는 삭제할 수 없습니다." : undefined}
            className="shrink-0 rounded-xl border border-danger-line/60 px-3 text-sm font-bold text-danger transition active:scale-96 disabled:opacity-30"
          >
            {removing === u.user_id ? "삭제 중…" : "삭제"}
          </button>
        </div>
        {errors[u.user_id] && (
          <p role="alert" className="text-sm text-danger">
            {errors[u.user_id]}
          </p>
        )}
      </li>
    );
  };

  return (
    <>
      <section>
        <h2 className="mb-2 text-2xl font-bold">
          접속 중 <span className="text-gold">{onlinePlayers.length}명</span>
          <span className="ml-2 text-base font-normal text-white/70">/ 가입 {players.length}명</span>
        </h2>
        <p className="flex flex-wrap gap-4 tabular-nums">
          {TEAM_IDS.map((id) => (
            <span key={id} className={teams[id].text}>
              {teams[id].name} {connected(id)} / {players.filter((u) => u.team === id).length}명
            </span>
          ))}
          <span className="text-white/70">미배정 {connected(null)}명</span>
        </p>
        <p className="mt-1 text-xs text-white/65">
          참가자 화면·대기 화면·리더보드를 열어 두고 30초 안에 신호를 보낸 참가자입니다. (호스트·관리자 제외) 휴대폰 화면이 꺼지면 30초 뒤 끊김으로 바뀝니다.
        </p>
        {!presenceOk && (
          <p role="alert" className="mt-1 text-sm text-danger">
            참가자 목록을 불러오지 못했습니다. 5초 뒤 다시 시도합니다.
          </p>
        )}
      </section>

      <section aria-label="팀 배정" className="space-y-4">
        <div
          className={`rounded-3xl border-4 p-5 text-center ${
            unassigned.length > 0 ? "border-gold bg-gold/10" : "border-white/15 bg-white/5"
          }`}
        >
          <p className="text-sm text-white/70">팀 배정을 기다리는 참가자</p>
          <p className={`text-6xl font-bold tabular-nums ${unassigned.length > 0 ? "text-gold" : "text-white/70"}`} role="status">
            {unassigned.length}
            <span className="ml-1 text-2xl">명</span>
          </p>
          <button
            type="button"
            onClick={assignRest}
            disabled={bulk.busy || named === 0}
            className="mt-4 w-full rounded-2xl bg-brand py-3 text-lg font-bold transition active:scale-96 disabled:opacity-30"
          >
            {bulk.busy ? "배정 중…" : `남은 인원 랜덤 배정${named ? ` (${named}명)` : ""}`}
          </button>
          {bulk.message && (
            <p role="status" className={`mt-2 text-sm ${bulk.ok ? "text-gold" : "text-danger"}`}>
              {bulk.message}
            </p>
          )}
        </div>

        <div>
          <h2 className="mb-1 text-2xl font-bold">팀별 인원</h2>
          <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {TEAM_IDS.map((id) => {
              const over = teams[id].members > teams[id].capacity;
              return (
                <li key={id} className={`rounded-xl border-2 px-2 py-2 text-center ${teams[id].border}`}>
                  <span className={`block truncate font-bold ${teams[id].text}`}>{teams[id].name}</span>
                  <span className={`text-lg font-bold tabular-nums ${over ? "text-danger" : ""}`}>
                    {teams[id].members}/{teams[id].capacity}명
                  </span>
                  {over && <span className="block text-xs text-danger">정원 초과</span>}
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-xs text-white/65">정원은 참고용이며 넘겨도 배정됩니다. 로그인 전 사전 배정 이메일도 인원에 포함됩니다.</p>
        </div>

        {live && (
          <p className="rounded-xl border border-gold/50 px-3 py-2 text-sm text-gold">
            게임 진행 중에는 팀을 옮길 수 없습니다. 게임을 종료하면 바꿀 수 있습니다. (미배정자 배정은 가능)
          </p>
        )}

        <div>
          <h2 className="text-2xl font-bold">
            미배정 <span className="text-gold">{unassigned.length}명</span>
          </h2>
          {unassigned.length === 0 ? (
            <p className="mt-1 text-sm text-white/70">모두 배정됐습니다.</p>
          ) : (
            <ul className="divide-y divide-white/10">{unassigned.map(row)}</ul>
          )}
        </div>

        <div>
          <h2 className="text-2xl font-bold">배정 완료 {assigned.length}명</h2>
          <ul className="divide-y divide-white/10">{assigned.map(row)}</ul>
        </div>
      </section>
    </>
  );
}
