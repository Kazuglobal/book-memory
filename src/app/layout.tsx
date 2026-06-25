import type { Metadata } from "next";
import localFont from "next/font/local";
import { Zen_Kaku_Gothic_New, Zen_Old_Mincho } from "next/font/google";
import { getLegalDisclosure } from "@/lib/appConfig";
import "./globals.css";

const siteSans = localFont({
  src: [
    {
      path: "./fonts/GeistVF.woff",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-noto-sans-jp",
});

const zenKaku = Zen_Kaku_Gothic_New({
  weight: ["300", "400", "500", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-zen-kaku-gothic",
});

const zenOldMincho = Zen_Old_Mincho({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-zen-old-mincho",
});

const SITE_TITLE = "おもいでえほん — 同窓会が、近況報告だけで終わらなくなる";
const SITE_DESCRIPTION =
  "幹事が無料で本棚をつくって招待URLを送るだけ。参加者の人生が一冊ずつ絵本になって集まる、同窓会向けのおもいで絵本アプリ。";
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://omoide-ehon.example";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: "%s — おもいでえほん",
  },
  description: SITE_DESCRIPTION,
  applicationName: "おもいでえほん",
  keywords: [
    "同窓会",
    "同期会",
    "絵本",
    "AI絵本",
    "思い出",
    "おもいでえほん",
    "招待URL",
    "本棚",
  ],
  openGraph: {
    type: "website",
    locale: "ja_JP",
    url: SITE_URL,
    siteName: "おもいでえほん",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "おもいでえほん — 同窓会のおもいで絵本アプリ",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og.png"],
  },
  alternates: {
    canonical: SITE_URL,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const legalDisclosure = getLegalDisclosure();

  return (
    <html lang="ja">
      <body
        className={`${siteSans.variable} ${zenKaku.variable} ${zenOldMincho.variable} font-sans antialiased bg-snow text-charcoal min-h-screen`}
      >
        <header className="sticky top-0 z-50 header-glass">
          <div className="app-header__inner max-w-6xl mx-auto px-5 py-3.5 flex items-center justify-between gap-4">
            <a href="/" className="app-header__brand flex items-center gap-2.5">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#111111]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
                </svg>
              </span>
              <span className="app-header__brand-text text-base font-medium text-[#111111] tracking-tight">
                おもいでえほん
              </span>
            </a>
            <div className="app-header__nav flex items-center gap-2">
              <a
                href="/library"
                className="flex items-center gap-1.5 text-sm font-medium text-[#707072] hover:text-[#111111] transition-colors px-3 py-1.5"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
                </svg>
                マイライブラリ
              </a>
              <a href="/shelf/new" className="hidden sm:inline-flex items-center justify-center rounded-full bg-[#111111] px-4 py-2 text-sm font-medium text-white transition-colors duration-200 hover:bg-[#707072]">
                本棚をつくる
              </a>
            </div>
          </div>
        </header>
        <main className="max-w-3xl mx-auto px-4 py-8">{children}</main>
        <footer className="mt-20">
          <div className="h-px bg-[#E5E5E5]" />
          <div className="max-w-6xl mx-auto px-4 py-10 flex flex-col gap-6 sm:flex-row sm:justify-between sm:items-start">
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium text-[#111111]">おもいでえほん</p>
              <p className="text-xs text-[#707072]">
                再会を、あとからも読み返せる思い出に。
              </p>
            </div>
            <nav
              aria-label="フッターメニュー"
              className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#707072]"
            >
              <a
                href="/legal"
                className="hover:text-[#111111] underline-offset-2 hover:underline"
              >
                特定商取引法に基づく表記
              </a>
              <a
                href="/legal/privacy"
                className="hover:text-[#111111] underline-offset-2 hover:underline"
              >
                プライバシーポリシー
              </a>
              <a
                href={`mailto:${legalDisclosure.contactEmail}`}
                className="hover:text-[#111111] underline-offset-2 hover:underline"
              >
                お問合せ
              </a>
              <a
                href="/support"
                className="hover:text-[#111111] underline-offset-2 hover:underline"
              >
                サポート / Support
              </a>
              <a
                href="/library"
                className="hover:text-[#111111] underline-offset-2 hover:underline"
              >
                マイライブラリ
              </a>
            </nav>
          </div>
          <div className="max-w-6xl mx-auto px-4 pb-8">
            <p className="text-[11px] text-[#9A9A9C]">
              © {new Date().getFullYear()} おもいでえほん. All rights reserved.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
