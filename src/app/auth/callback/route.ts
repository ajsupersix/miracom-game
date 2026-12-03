import { NextResponse, type NextRequest } from "next/server";
import { safePath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(safePath(params.get("next")), request.url));
    }
    // 리다이렉트 URL 불일치, 인앱 브라우저에서 PKCE 쿠키 유실 등은 여기서만 구분할 수 있다.
    console.error("[auth-callback] exchange", error.code ?? "", error.status ?? "", error.message);
  } else {
    // 로그인 제공자(카카오·구글)가 거부하거나 취소하면 code 없이 error가 온다.
    console.error("[auth-callback] provider", params.get("error") ?? "no code", params.get("error_description") ?? "");
  }
  return NextResponse.redirect(new URL("/login?error=1", request.url));
}
