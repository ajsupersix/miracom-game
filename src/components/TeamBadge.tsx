"use client";

import { useTeams } from "@/components/TeamsProvider";
import type { Team } from "@/lib/types";

/** 팀 색 배지. 크기는 className의 글자 크기를 따른다. 팀이 없으면 아무것도 그리지 않는다. */
export default function TeamBadge({ team, className = "text-xs" }: { team?: Team | null; className?: string }) {
  const teams = useTeams();
  if (!team) return null;
  return (
    <span
      className={`inline-block max-w-[7em] shrink-0 truncate rounded-full px-[0.7em] py-[0.1em] align-middle font-bold leading-snug text-white ${teams[team].bg} ${className}`}
    >
      {teams[team].name}
    </span>
  );
}
