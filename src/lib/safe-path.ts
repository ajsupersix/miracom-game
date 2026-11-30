/** 로그인 후 이동할 경로. 외부 주소로 보내지 않도록 앱 내부 경로만 허용한다. */
export function safePath(path: unknown): string {
  return typeof path === "string" && /^\/(?![/\\])[^\\\s]*$/.test(path) ? path : "/";
}
