import Logo from "@/components/Logo";
import Title from "@/components/Title";
import { safePath } from "@/lib/safe-path";
import LoginButton from "./LoginButton";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-between px-6 py-12">
      <Logo className="h-6 w-auto" />
      <div className="text-center">
        <Title className="text-3xl" />
        <p className="mt-6 text-white/70">로그인하고 미니게임에 참여하세요.</p>
      </div>
      <div className="w-full">
        {error && (
          <p role="alert" className="mb-3 text-center text-sm text-red-300">
            로그인에 실패했습니다. 다시 시도해 주세요.
          </p>
        )}
        <LoginButton next={safePath(next)} />
        <p className="mt-3 text-center text-xs text-white/50">
          카카오톡 등 앱 안의 브라우저에서는 Google 로그인이 차단됩니다. 카카오 로그인을 쓰거나 Chrome·Safari로 열어 주세요.
        </p>
      </div>
    </main>
  );
}
