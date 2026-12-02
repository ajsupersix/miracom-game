import type { Metadata } from "next";
import Banner from "@/components/Banner";
import Logo from "@/components/Logo";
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
      {/* 행사명은 현수막에 들어 있으므로 화면에는 따로 그리지 않고, 제목은 스크린 리더용으로만 둔다. */}
      <h1 className="sr-only">{TITLE}</h1>
      <Banner preload />
      {/* 현수막과 본문을 나누는 얇은 골드 라인 */}
      <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-gold/70 to-transparent" />
      <div className="mx-auto flex max-w-xl flex-col items-center gap-7 px-5 pt-10 sm:pt-14">
        <WelcomeLive initial={info} />
        <Logo className="mt-4 h-4 w-auto opacity-50" />
      </div>
    </main>
  );
}
