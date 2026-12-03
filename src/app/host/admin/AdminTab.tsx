"use client";

import { useState } from "react";
import type { Game, Participant } from "@/lib/types";
import ResetPanel from "../../admin/ResetPanel";
import { useHostRun } from "../run";
import { deleteAllParticipants } from "./actions";
import { DELETE_ALL_WORD } from "./words";

export const RESET_WORD = "초기화";

export default function AdminTab({
  sections,
  participantCount,
}: {
  sections: { game: Game; participants: Participant[] }[];
  /** 호스트·관리자를 뺀 가입자 수. 전체 삭제 대상 인원이다. */
  participantCount: number;
}) {
  const { run, busy, message, setMessage } = useHostRun();
  const [typed, setTyped] = useState("");
  const [deleteTyped, setDeleteTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState<{ message: string; failed: boolean } | null>(null);

  async function deleteAll() {
    if (deleteTyped !== DELETE_ALL_WORD) return;
    if (!window.confirm(`참가자 ${participantCount}명의 계정, 프로필, 팀 배정, 모든 게임 기록, 그림, 응원 점수를 삭제합니다. 계속할까요?`)) return;
    if (!window.confirm("정말 삭제할까요? 되돌릴 수 없습니다. 삭제된 참가자는 다시 로그인해 새로 가입해야 합니다.")) return;
    setDeleting(true);
    setDeleteResult(null);
    const result = await deleteAllParticipants(deleteTyped);
    setDeleting(false);
    setDeleteResult(result);
    if (!result.failed) setDeleteTyped("");
  }

  async function resetAll() {
    if (typed !== RESET_WORD) return;
    if (!window.confirm("모든 게임 기록, 결과, 응원 점수를 지우고 처음 스테이지로 돌아갑니다. 계속할까요?")) return;
    if (!window.confirm("정말 초기화할까요? 되돌릴 수 없습니다. 행사 중에는 누르지 마세요.")) return;
    if (await run("host_reset_all")) {
      setMessage("전체 초기화를 마쳤습니다.");
      setTyped("");
    }
  }

  return (
    <main className="host-ui mx-auto max-w-[900px] px-4 py-6 xl:py-10">
      <h1 className="mb-6 text-[32px] font-bold">관리</h1>
      <p role="alert" className="mb-10 rounded-3xl bg-danger-fill/15 p-6 text-2xl font-bold text-danger ring-2 ring-danger-line">
        행사 중에는 사용하지 마세요. 초기화한 기록은 되돌릴 수 없습니다.
      </p>

      <section className="mb-12 space-y-4 rounded-3xl surface p-8">
        <h2 className="text-xl font-bold">기록 전체 초기화 (리허설용)</h2>
        <p className="text-white/70">모든 게임 기록·결과·응원 점수를 지우고 처음 스테이지로 돌아갑니다. 이름과 팀 배정은 유지됩니다.</p>
        <label className="block">
          <span className="text-white/70">실행하려면 「{RESET_WORD}」를 입력하세요</span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-3 outline-none focus:border-gold"
          />
        </label>
        <button
          disabled={busy || typed !== RESET_WORD}
          onClick={resetAll}
          className="min-h-16 w-full rounded-2xl border border-danger-line text-xl font-bold text-danger disabled:opacity-30"
        >
          기록 전체 초기화
        </button>
        {message && (
          <p role="status" className="text-gold">
            {message}
          </p>
        )}
      </section>

      <section className="mb-12 space-y-4 rounded-3xl surface p-8">
        <h2 className="text-xl font-bold">가입자 전체 삭제</h2>
        <p className="text-white/70">
          호스트·관리자를 뺀 가입자의 계정(로그인 정보 포함), 프로필, 팀 배정, 모든 게임 기록, 그림, 응원 점수를 지웁니다. 게임 설정, 팀
          이름, 제시어, 행사 정보, 이메일 사전 배정은 유지됩니다.
        </p>
        <p className="text-2xl font-bold text-danger" role="status">
          삭제될 참가자 {participantCount}명
        </p>
        <label className="block">
          <span className="text-white/70">실행하려면 「{DELETE_ALL_WORD}」를 입력하세요</span>
          <input
            value={deleteTyped}
            onChange={(e) => setDeleteTyped(e.target.value)}
            className="mt-1 w-full rounded-xl border border-white/20 bg-white/10 px-3 py-3 outline-none focus:border-gold"
          />
        </label>
        <button
          disabled={deleting || participantCount === 0 || deleteTyped !== DELETE_ALL_WORD}
          onClick={deleteAll}
          className="min-h-16 w-full rounded-2xl bg-danger-fill text-xl font-bold text-white transition active:scale-96 disabled:opacity-30"
        >
          {deleting ? "삭제하는 중…" : "가입자 전체 삭제"}
        </button>
        {deleteResult && (
          <p role="status" className={deleteResult.failed ? "text-danger" : "text-gold"}>
            {deleteResult.message}
          </p>
        )}
      </section>

      <h2 className="mb-4 text-xl font-bold">게임별 기록 초기화</h2>
      <div className="space-y-10">
        {sections.map(({ game, participants }) => (
          <div key={game.id} className="rounded-3xl surface p-8">
            <ResetPanel game={game} participants={participants} />
          </div>
        ))}
      </div>
    </main>
  );
}
