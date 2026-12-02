import type { Metadata, Viewport } from "next";
import Snowfall from "@/components/Snowfall";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

// 공유 미리보기 이미지를 절대 주소로 만들 때 쓴다. Vercel에서는 운영 도메인이 자동으로 들어온다.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  ? process.env.NEXT_PUBLIC_SITE_URL
  : process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "미라콤아이앤씨 People팀 2026 송년회",
  description: "송년회 미니게임",
};

export const viewport: Viewport = { themeColor: "#0a1633" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className="antialiased">
      <body className="min-h-dvh">
        <Snowfall />
        <div className="relative z-10">{children}</div>
      </body>
    </html>
  );
}
