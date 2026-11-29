import { createClient } from "@supabase/supabase-js";

export interface ScoreRow {
  id: number | string;
  player_name: string;
  game_type: string;
  score: number;
  created_at?: string;
}

const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
const rawAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

// Strip trailing /rest/v1 if someone pasted the REST endpoint instead of the Project URL
const normalizedUrl = rawUrl.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");

const isValidHttpUrl = (value: string) => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

export const isSupabaseConfigured =
  isValidHttpUrl(normalizedUrl) &&
  rawAnonKey.length > 0 &&
  !rawAnonKey.includes("붙여넣기");

const supabaseUrl = isValidHttpUrl(normalizedUrl)
  ? normalizedUrl
  : "https://placeholder.supabase.co";
const supabaseAnonKey = rawAnonKey || "placeholder-anon-key";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
