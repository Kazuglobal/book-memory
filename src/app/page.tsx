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
    <div className="flex flex-col items-center gap-10 py-12 bg-dots">
      {/* Hero */}
      <div className="text-center space-y-5">
        <div className="inline-flex items-center justify-center w-24 h-24 rounded-full bg-gradient-to-br from-candy/20 to-lavender/20 animate-float">
          <BookOpenIcon className="w-12 h-12 text-candy" />
        </div>
        <h1 className="text-3xl font-bold text-charcoal leading-relaxed">
          あなたの思い出を、<br />
          <span className="bg-gradient-to-r from-candy via-lavender to-sky bg-clip-text text-transparent">
            世界にひとつだけの絵本
          </span>
          にします
        </h1>
        <p className="text-charcoal-light text-lg max-w-md mx-auto">
          むかしの思い出を教えてください。<br />
          AIがやさしい絵本にしてお届けします。
        </p>
      </div>

      {/* How it works */}
      <div className="flex flex-col sm:flex-row gap-6 w-full max-w-lg">
        {steps.map((item) => (
          <div
            key={item.step}
            className={`flex-1 bg-gradient-to-b ${item.color} rounded-3xl p-5 text-center border ${item.border} card-lift shadow-book`}
          >
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-white shadow-sm mb-3">
              {item.icon}
            </div>
            <div className="text-xs font-bold text-lavender mb-1">STEP {item.step}</div>
            <p className="text-base font-bold text-charcoal whitespace-pre-line">
              {item.text}
            </p>
          </div>
        ))}
      </div>

      {/* CTA */}
      <button
        onClick={startInterview}
        disabled={loading}
        className="btn-primary text-xl disabled:opacity-50"
      >
        {loading ? "準備しています..." : "思い出を絵本にする"}
      </button>

      {error && (
        <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-base border border-candy/20">
          {error}
        </div>
      )}

      {/* Library link */}
      <a
        href="/library"
        className="text-charcoal-light hover:text-candy transition-colors text-base underline decoration-dotted underline-offset-4"
      >
        作った絵本を見る（マイライブラリ）
      </a>
    </div>
  );
}
