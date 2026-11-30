import { createBrowserClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

/** 브라우저용. createBrowserClient는 내부에서 인스턴스를 하나만 만든다. */
export function createClient() {
  const { url, key } = supabaseEnv();
  return createBrowserClient(url, key);
}
