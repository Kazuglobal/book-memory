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
        className={`${notoSansJP.variable} font-sans antialiased bg-cloud text-charcoal min-h-screen`}
      >
        <header className="bg-gradient-to-r from-candy via-lavender to-sky sticky top-0 z-50 shadow-md">
          <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
            <a href="/" className="text-xl font-bold text-white tracking-wide drop-shadow-sm">
              おもいでえほん
            </a>
            <a
              href="/library"
              className="text-base text-white/90 hover:text-white transition-colors font-bold"
            >
              マイライブラリ
            </a>
          </div>
        </header>
        <main className="max-w-3xl mx-auto px-4 py-8">{children}</main>
        <footer className="mt-16">
          <div className="h-1 bg-gradient-to-r from-candy via-sunshine to-mint" />
          <div className="max-w-3xl mx-auto px-4 py-6 text-center text-sm text-charcoal-light">
            家族の思い出を大切に
          </div>
        </footer>
      </body>
    </html>
  );
}
