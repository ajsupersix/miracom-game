"use client";

import TugScene from "@/components/TugScene";
import { useTug } from "@/hooks/useTug";
import type { Team } from "@/lib/types";
import { useTugSound } from "./useSounds";

/** 줄다리기 대형 화면. winner는 공개된 승리 팀(직접 지정 포함). */
export default function TugBoard({ version, winner }: { version: number; winner: Team | null }) {
  const { round, step, loaded } = useTug({ version, watch: true });
  useTugSound(round, step, winner);

  return (
    <div className="flex min-h-0 flex-1 items-center">
      <TugScene round={round} step={step} loaded={loaded} winner={winner} />
    </div>
  );
}
