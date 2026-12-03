"use client";

import Link from "next/link";
import { useTeamGameScores } from "@/hooks/useTeamGameScores";

/** 첫 게임 결과가 공개되기 전에는 리더보드 링크를 숨긴다. */
export default function LeaderboardLink() {
  const scores = useTeamGameScores(0);
  if (!scores?.length) return null;
  return (
    <Link href="/leaderboard" className="inline-flex min-h-12 items-center px-3">
      리더보드
    </Link>
  );
}
