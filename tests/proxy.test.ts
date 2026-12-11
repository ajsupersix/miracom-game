import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = {
  access_token: `${b64({ alg: "ES256", kid: "k" })}.${b64({ sub: "u", exp })}.c2ln`,
  refresh_token: "r",
  expires_at: exp,
  user: { id: "u" },
};

const visit = (cookie = "") => proxy(new NextRequest("https://app.test/leaderboard", { headers: { cookie } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("proxy 로그인 확인", () => {
  const setup = () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "key");
    // 서버 장애: 모든 요청이 522
    vi.stubGlobal("fetch", async () => new Response("error", { status: 522 }));
  };

  it("서버 장애로 확인하지 못하면 /login으로 보내지 않는다", async () => {
    setup();
    const res = await visit(`sb-ref-auth-token=base64-${b64(session)}`);
    expect(res.headers.get("location")).toBeNull();
  });

  it("로그인 정보가 없으면 /login으로 보낸다", async () => {
    setup();
    const res = await visit();
    expect(res.headers.get("location")).toContain("/login");
  });
});
