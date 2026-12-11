import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

/** 입장이 닫혀 있어도 막지 않는 경로: 행사 안내와 로그인 처리 */
const alwaysOpen = (pathname: string) => pathname === "/welcome" || pathname.startsWith("/auth/");

/** 호스트·관리자 화면. 페이지가 로그인과 관리자 권한을 직접 확인한다. */
const isStaffPath = (path: string | null) => !!path && /^\/(host|admin)(\/|\?|$)/.test(path);

// 요청마다 DB를 읽지 않도록 입장 상태를 잠깐 기억한다. (호스트가 열면 몇 초 안에 반영된다.)
const CACHE_MS = 2000;
let cached: { open: boolean; at: number } | null = null;

/** 입장 상태. 읽지 못하면(마이그레이션 전·일시 오류) 참가자를 막지 않도록 열린 것으로 본다. */
async function isEntryOpen(supabase: ReturnType<typeof createServerClient>) {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.open;
  const { data, error } = await supabase.from("event_info").select("entry_open").maybeSingle();
  if (error || !data) return true;
  cached = { open: data.entry_open === true, at: Date.now() };
  return cached.open;
}

/** 세션 쿠키를 갱신하고, 비로그인 사용자는 로그인 화면으로 보내며, 입장이 닫혀 있으면 /welcome으로 돌려보낸다. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  const { data, error } = await supabase.auth.getClaims();
  // 서버 장애로 확인하지 못한 것은 비로그인이 아니다. /login으로 보내지 않고, 페이지가 다시 확인해 "다시 시도" 화면을 보여 준다.
  if (isAuthRetryableFetchError(error)) return response;
  const { pathname, search } = request.nextUrl;
  const redirectTo = (target: URL) => {
    const redirect = NextResponse.redirect(target);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  // 입장이 닫혀 있으면 호스트·관리자 외에는 /welcome으로 보낸다.
  // 호스트가 로그인할 수 있도록 /host·/admin과 그리로 가는 로그인 화면은 열어 둔다. (페이지가 권한을 다시 확인한다.)
  if (!alwaysOpen(pathname) && !(await isEntryOpen(supabase))) {
    const staffRoute =
      isStaffPath(pathname) || (pathname === "/login" && isStaffPath(request.nextUrl.searchParams.get("next")));
    if (!staffRoute) {
      const admin = data?.claims ? await supabase.rpc("is_admin") : null;
      if (admin?.data !== true) return redirectTo(new URL("/welcome", request.url));
    }
  }

  const isPublic = pathname === "/login" || pathname === "/welcome" || pathname.startsWith("/auth/");
  if (!data?.claims && !isPublic) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return redirectTo(login);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|ico|webp|mp3)$).*)"],
};
