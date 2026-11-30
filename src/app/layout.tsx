import type { Metadata, Viewport } from "next";
import Snowfall from "@/components/Snowfall";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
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
