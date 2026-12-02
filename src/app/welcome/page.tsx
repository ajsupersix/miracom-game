import type { Metadata } from "next";
import Link from "next/link";
import Banner from "@/components/Banner";
import Logo from "@/components/Logo";
import Title from "@/components/Title";
import { loadEventInfo } from "@/lib/load-event-info";
import { createClient } from "@/lib/supabase/server";
import WelcomeLive from "./WelcomeLive";

const TITLE = "미라콤아이앤씨 People팀 2026 송년회";
const DESCRIPTION = "소중한 여러분들이 있어 2026년이 빛났습니다. 행사 안내와 길찾기, 미니게임 참여는 여기에서.";

// 카카오톡 등 공유 미리보기. 이미지는 public/og-image.png (1200×630)이다.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "미라콤아이앤씨 People팀",
    url: "/welcome",
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: TITLE }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og-image.png"] },
};

/** 로그인 없이 볼 수 있는 행사 안내 페이지 */
export default async function WelcomePage() {
  const info = await loadEventInfo(await createClient());

  return (
    <main className="pb-12">
      <Banner preload />
      <div className="mx-auto flex max-w-xl flex-col items-center gap-6 px-5 pt-8">
        <Logo className="h-5 w-auto" />
        <Title className="text-3xl" />
        <WelcomeLive initial={info} />
        <Link
          href="/"
          className="mt-2 w-full rounded-2xl bg-brand py-4 text-center text-lg font-bold transition active:scale-[0.98]"
        >
          미니게임 참여하기
        </Link>
      </div>
    </main>
  );
}
