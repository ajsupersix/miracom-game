"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

/** 팀이 배정되는지 주기적으로 확인한다. */
export default function WaitForTeam() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(async () => {
      const { data } = await createClient().rpc("my_team");
      if (data) router.replace("/");
    }, 5000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
