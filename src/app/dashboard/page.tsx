import { requireProfile } from "@/lib/auth";
import type { Game } from "@/lib/types";
import Dashboard from "./Dashboard";

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const requested = (await searchParams).game;
  const { supabase } = await requireProfile("/dashboard");
  const { data, error } = await supabase.from("games").select("*").order("sort_order").returns<Game[]>();
  if (error) throw new Error(error.message);

  const initial = data.find((g) => g.id === requested)?.id ?? data[0]?.id ?? "";
  return <Dashboard games={data} initialGameId={initial} />;
}
