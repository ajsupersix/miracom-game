"use server";

/** 호스트 화면의 RPC 오류를 서버(Vercel 함수 로그)에 남긴다. 인자 값은 남기지 않는다. */
export async function logClientError(fn: string, error: { message: string; code?: string; details?: string; hint?: string }) {
  console.error("[host-rpc]", fn, error.code ?? "", error.message, error.details ?? "", error.hint ?? "");
}
