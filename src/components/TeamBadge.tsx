"use client";

import { useTeams } from "@/components/TeamsProvider";
import type { Team } from "@/lib/types";

/** 팀 색 배지. 크기는 className의 글자 크기를 따른다. 팀이 없으면 아무것도 그리지 않는다. */
export default function TeamBadge({ team, className = "text-xs" }: { team?: Team | null; className?: string }) {
  const teams = useTeams();
  if (!team) return null;
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-full px-[0.7em] py-[0.1em] align-middle font-bold leading-snug text-white ${teams[team].bg} ${className}`}
    >
      <span
        className="inline-block"
        style={{ fontSize: `${[...teams[team].name].length <= 4 ? 1 : [...teams[team].name].length <= 6 ? 0.9 : 0.8}em` }}
      >
        {teams[team].name}
      </span>
    </span>
  );
}
