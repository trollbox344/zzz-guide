import type { Metadata } from "next";
import Link from "next/link";
import { loadAgents } from "@/lib/data";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ZZZ 에이전트 가이드 & 딜 계산기", template: "%s | ZZZ 가이드" },
  description: "젠레스 존 제로 에이전트 스탯·스킬 배율 기반 딜 계산기 (비공식 팬 사이트)",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const meta = loadAgents()[0]?.meta;
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur">
          <nav className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-5 sm:px-8">
            <Link href="/" className="mr-4 flex items-center gap-2 text-base font-extrabold tracking-tight">
              <span className="rounded-md bg-accent px-1.5 py-0.5 text-sm text-accent-ink">ZZZ</span>
              가이드
            </Link>
            <Link href="/" className="rounded-full px-4 py-1.5 text-sm text-muted transition hover:bg-raised hover:text-ink">에이전트</Link>
            <Link href="/calculator" className="rounded-full px-4 py-1.5 text-sm text-muted transition hover:bg-raised hover:text-ink">딜 계산기</Link>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-8 sm:px-8 sm:py-10">{children}</main>
        <footer className="border-t border-line px-5 py-8 text-center text-xs leading-relaxed text-subtle">
          비공식 팬 사이트이며 HoYoverse와 무관합니다.
          <br />
          게임 버전 {meta?.gameVersion ?? "?"} · 데이터 갱신 {meta?.updatedAt ?? "?"} · 출처: Enka.Network, Zenless Zone Zero Fandom Wiki · 이미지: Enka.Network
        </footer>
      </body>
    </html>
  );
}
