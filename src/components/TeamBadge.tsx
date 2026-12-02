"use client";

import { useTeams } from "@/components/TeamsProvider";
import type { Team } from "@/lib/types";

/** 팀 색 배지. 크기는 className의 글자 크기를 따른다. 팀이 없으면 아무것도 그리지 않는다. */
export default function TeamBadge({ team, className = "text-xs", fixed = false }: { team?: Team | null; className?: string; /** true면 긴 이름도 글자를 줄이지 않는다. (프로젝터 화면: 24px 미만으로 내려가지 않게) */ fixed?: boolean }) {
  const teams = useTeams();
  if (!team) return null;
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-full px-[0.7em] py-[0.1em] align-middle font-bold leading-snug text-white ${teams[team].bg} ${className}`}
    >
      <span
        className="inline-block"
        style={{ fontSize: `${fixed || [...teams[team].name].length <= 4 ? 1 : [...teams[team].name].length <= 6 ? 0.9 : 0.8}em` }}
      >
        {teams[team].name}
      </span>
    </span>
  );
}
