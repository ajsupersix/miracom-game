"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTeams } from "@/components/TeamsProvider";
import { createClient } from "@/lib/supabase/client";
import type { Team } from "@/lib/types";

/** 사회자가 팀을 옮기면 따라가고, 미배정이 되면 팀 선택 화면으로 보낸다. */
export function useMyTeam(initial: Team) {
  const router = useRouter();
  const { revision } = useTeams();
  const [team, setTeam] = useState(initial);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error } = await createClient().rpc("my_team");
      if (!active || error) return;
      if (data) setTeam(data as Team);
      else router.replace("/choose-team");
    })();
    return () => {
      active = false;
    };
  }, [revision, router]);

  return team;
}
