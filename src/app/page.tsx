"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpenIcon, ChatBubbleIcon, PaintbrushIcon, BookCompletedIcon } from "@/components/Icons";

export default function Home() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startInterview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/interviews", { method: "POST" });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || "開始に失敗しました");
        setLoading(false);
        return;
      }
      router.push(`/interview/${json.data.interviewId}`);
    } catch {
      setError("通信エラーが発生しました");
      setLoading(false);
    }
  };

  const steps = [
    {
      step: "1",
      icon: <ChatBubbleIcon className="w-8 h-8 text-candy" />,
      text: "5つの質問に\n答えるだけ",
      color: "from-candy/20 to-candy/5",
      border: "border-candy/30",
    },
    {
      step: "2",
      icon: <PaintbrushIcon className="w-8 h-8 text-sunshine-dark" />,
      text: "絵のスタイルを\n選ぶ",
      color: "from-sunshine/20 to-sunshine/5",
      border: "border-sunshine/30",
    },
    {
      step: "3",
      icon: <BookCompletedIcon className="w-8 h-8 text-mint" />,
      text: "絵本の\nできあがり",
      color: "from-mint/20 to-mint/5",
      border: "border-mint/30",
    },
  ];

  return (
    <div className="flex flex-col items-center gap-14 py-10">
      {/* Hero */}
      <div className="relative w-full text-center space-y-6 pt-4">
        {/* Decorative blobs */}
        <div className="absolute -top-4 left-1/2 -translate-x-1/2 w-72 h-72 bg-gradient-to-br from-candy/15 via-lavender/10 to-sky/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative inline-flex items-center justify-center w-28 h-28 rounded-3xl bg-gradient-to-br from-candy/20 via-lavender/15 to-sky/10 border border-white shadow-book animate-float">
          <div className="absolute inset-1 rounded-2xl bg-white/60 backdrop-blur-sm" />
          <BookOpenIcon className="relative w-14 h-14 text-candy" />
        </div>

        <div className="space-y-3">
          <h1 className="text-3xl sm:text-4xl font-bold text-charcoal leading-snug">
            あなたの思い出を、<br />
            <span className="bg-gradient-to-r from-candy via-lavender to-sky bg-clip-text text-transparent">
              世界にひとつだけの絵本
            </span>
            にします
          </h1>
          <p className="text-charcoal-light text-base sm:text-lg max-w-sm mx-auto leading-relaxed">
            むかしの思い出を教えてください。<br />
            AIがやさしい絵本にしてお届けします。
          </p>
        </div>
      </div>

      {/* How it works */}
      <div className="relative w-full max-w-lg">
        {/* Connecting line (desktop) */}
        <div className="absolute top-12 left-[calc(16.7%+28px)] right-[calc(16.7%+28px)] h-0.5 bg-gradient-to-r from-candy/30 via-sunshine/30 to-mint/30 hidden sm:block" />

        <div className="flex flex-col sm:flex-row gap-4">
          {steps.map((item) => (
            <div
              key={item.step}
              className={`flex-1 relative bg-gradient-to-b ${item.color} rounded-3xl p-5 text-center border ${item.border} card-lift shadow-book`}
            >
              <div className="relative inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white shadow-sm mb-3">
                {item.icon}
                <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-lavender text-white text-[10px] font-bold flex items-center justify-center">
                  {item.step}
                </span>
              </div>
              <p className="text-base font-bold text-charcoal whitespace-pre-line leading-snug">
                {item.text}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="flex flex-col items-center gap-4">
        <button
          onClick={startInterview}
          disabled={loading}
          className="btn-primary text-xl disabled:opacity-50 px-10"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <svg className="animate-spin w-5 h-5" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
              </svg>
              準備しています...
            </span>
          ) : "思い出を絵本にする ✨"}
        </button>

        {error && (
          <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-base border border-candy/20">
            {error}
          </div>
        )}

        <a
          href="/library"
          className="flex items-center gap-1.5 text-sm text-charcoal-light hover:text-lavender transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
          </svg>
          作った絵本を見る（マイライブラリ）
        </a>
        <a
          href="/shelf/new"
          className="flex items-center gap-1.5 text-sm text-charcoal-light hover:text-lavender transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 7.5h18"/><path d="M6 7.5V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1.5"/><path d="M5 7.5h14l-1 11a2 2 0 0 1-2 1.5H8a2 2 0 0 1-2-1.5z"/><path d="M12 11v6"/><path d="M9 14h6"/>
          </svg>
          同期会や家族用の共有本棚をつくる
        </a>
      </div>
    </div>
  );
}
