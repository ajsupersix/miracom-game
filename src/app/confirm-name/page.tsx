import { redirect } from "next/navigation";
import Logo from "@/components/Logo";
import { getClaims } from "@/lib/auth";
import { safePath } from "@/lib/safe-path";
import { createClient } from "@/lib/supabase/server";
import NameForm from "./NameForm";

export default async function ConfirmNamePage({ searchParams }: PageProps<"/confirm-name">) {
  const next = safePath((await searchParams).next);
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("id").eq("id", claims.sub).maybeSingle();
  if (profile) redirect(next);

  const meta = claims.user_metadata ?? {};
  const defaultName = String(meta.full_name ?? meta.name ?? "").slice(0, 20);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-6 py-12">
      <Logo className="mx-auto h-5 w-auto" />
      <div className="text-center">
        <h1 className="text-2xl font-bold">이름을 확인해 주세요</h1>
        <p className="mt-3 text-white/70">
          리더보드와 대형 화면에 표시되는 이름입니다.
          <br />
          <strong className="text-gold">한 번 확정하면 바꿀 수 없습니다.</strong>
        </p>
      </div>
      <NameForm defaultName={defaultName} next={next} />
    </main>
  );
}
