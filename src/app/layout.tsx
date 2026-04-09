import type { Metadata } from "next";
import { Noto_Sans_JP } from "next/font/google";
import "./globals.css";

const notoSansJP = Noto_Sans_JP({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-noto-sans-jp",
});

export const metadata: Metadata = {
  title: "おもいでえほん",
  description:
    "あなたの思い出を、世界にひとつだけの絵本にします。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body
        className={`${notoSansJP.variable} font-sans antialiased bg-snow text-charcoal min-h-screen`}
      >
        <header className="sticky top-0 z-50 header-glass">
          <div className="max-w-3xl mx-auto px-5 py-3.5 flex items-center justify-between">
            <a href="/" className="flex items-center gap-2.5 group">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-candy to-lavender shadow-sm group-hover:scale-110 transition-transform">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
                </svg>
              </span>
              <span className="text-lg font-bold bg-gradient-to-r from-candy via-lavender to-sky bg-clip-text text-transparent">
                おもいでえほん
              </span>
            </a>
            <a
              href="/library"
              className="flex items-center gap-1.5 text-sm font-bold text-charcoal-light hover:text-lavender transition-colors px-3 py-1.5 rounded-full hover:bg-lavender/10"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
              </svg>
              マイライブラリ
            </a>
          </div>
        </header>
        <main className="max-w-3xl mx-auto px-4 py-8">{children}</main>
        <footer className="mt-20">
          <div className="h-px bg-gradient-to-r from-transparent via-candy/30 to-transparent mx-8" />
          <div className="max-w-3xl mx-auto px-4 py-8 flex flex-col items-center gap-2">
            <span className="text-lg">📖</span>
            <p className="text-sm text-charcoal-light">家族の思い出を、永遠の絵本に</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
