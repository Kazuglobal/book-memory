"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  ChatBubbleIcon,
  PaintbrushIcon,
  BookCompletedIcon,
  BookOpenIcon,
  BookStackIcon,
} from "@/components/Icons";
import { PRICING_PLANS } from "@/lib/constants";

const IsometricScene = dynamic(
  () => import("@/components/IsometricScene"),
  { ssr: false }
);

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

  const problemItems = [
    "「元気にやってるよ」で終わってしまう近況報告",
    "聞きたいことはあるのに、なんとなく聞けない",
    "帰り道に「もっと話せばよかった」と思う",
  ];

  const solutionItems = [
    {
      icon: <ChatBubbleIcon className="w-7 h-7 text-candy" />,
      title: "AIが優しくインタビュー",
      desc: "5つの問いを、会話形式で丁寧に聞き出します",
      color: "from-candy/15 to-candy/5",
      border: "border-candy/25",
    },
    {
      icon: <BookOpenIcon className="w-7 h-7 text-lavender" />,
      title: "人生の核心を言葉にする",
      desc: "仕事、家族、大切にしてきたことが絵本のページになります",
      color: "from-lavender/15 to-lavender/5",
      border: "border-lavender/25",
    },
    {
      icon: <BookStackIcon className="w-7 h-7 text-mint" />,
      title: "同期みんなの絵本が本棚に並ぶ",
      desc: "一冊一冊が集まって、名簿より大切なものが生まれます",
      color: "from-mint/15 to-mint/5",
      border: "border-mint/25",
    },
  ];

  const useCases = [
    {
      icon: <BookStackIcon className="w-8 h-8 text-lavender" />,
      label: "同窓会・同期会",
      desc: "グループで作れば、再会がもっと深くなる",
      color: "from-lavender/15 to-sky/10",
      border: "border-lavender/25",
    },
    {
      icon: <BookOpenIcon className="w-8 h-8 text-sunshine-dark" />,
      label: "家族（祖父母の人生）",
      desc: "おじいちゃんおばあちゃんの歩んだ道を絵本に",
      color: "from-sunshine/15 to-coral/10",
      border: "border-sunshine/30",
    },
    {
      icon: <BookCompletedIcon className="w-8 h-8 text-mint" />,
      label: "子どもの成長記録",
      desc: "生まれた日からの奇跡を、永遠の一冊に",
      color: "from-mint/15 to-sky/10",
      border: "border-mint/25",
    },
  ];

  const spinnerSvg = (
    <svg className="animate-spin w-5 h-5" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
  );

  return (
    <div className="flex flex-col items-center gap-14 py-10">

      {/* ① Hero */}
      <div className="relative w-full">
        <div className="absolute -top-4 left-1/2 -translate-x-1/2 w-96 h-72 bg-gradient-to-br from-candy/15 via-lavender/10 to-sky/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative flex flex-col sm:flex-row items-center gap-8">
          <div className="flex-1 text-center sm:text-left space-y-6">
            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl font-bold text-charcoal leading-snug">
                あの人、今どんな人生を
                <br />
                <span className="bg-gradient-to-r from-candy via-lavender to-sky bg-clip-text text-transparent">
                  生きているんだろう。
                </span>
              </h1>
              <p className="text-charcoal-light text-base sm:text-lg leading-relaxed max-w-sm mx-auto sm:mx-0">
                同窓会で久しぶりに会っても、時間はあっという間。
                本当のことは、なかなか聞けない。
                <br /><br />
                5つの質問に答えるだけで、あなたの人生がやさしい絵本になります。
                同期みんなで作れば、名簿より大切なものが生まれます。
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-3">
              <button
                onClick={startInterview}
                disabled={loading}
                className="btn-primary text-xl disabled:opacity-50 px-10"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    {spinnerSvg}
                    準備しています...
                  </span>
                ) : "自分の人生を絵本にする"}
              </button>
              <a href="/shelf/new" className="btn-secondary text-sm">
                グループで作る（幹事の方はこちら）
              </a>
            </div>
            {error && (
              <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-base border border-candy/20 max-w-sm mx-auto sm:mx-0">
                {error}
              </div>
            )}
          </div>
          <div className="w-full sm:w-80 h-64 sm:h-80 flex-shrink-0">
            <IsometricScene />
          </div>
        </div>
      </div>

      {/* ② Problem（共感） */}
      <div className="w-full">
        <div className="bg-gradient-to-b from-lavender/10 to-sky/5 rounded-3xl p-6 sm:p-8 space-y-5">
          <p className="text-center text-sm font-bold text-lavender-dark tracking-widest">
            こんな経験、ありませんか？
          </p>
          <ul className="space-y-4 max-w-md mx-auto">
            {problemItems.map((item) => (
              <li key={item} className="flex items-start gap-3 text-charcoal text-base leading-relaxed">
                <span className="mt-0.5 text-lavender font-bold flex-shrink-0">—</span>
                <span>「{item}」</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* ③ Solution（解決策） */}
      <div className="w-full space-y-5">
        <div className="text-center space-y-1">
          <p className="text-sm font-bold text-candy tracking-widest">
            だから、絵本で語ってもらう。
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-charcoal">
            あなたの人生を、みんなの絵本に。
          </h2>
        </div>
        <div className="flex flex-col sm:flex-row gap-4">
          {solutionItems.map((item) => (
            <div
              key={item.title}
              className={`flex-1 bg-gradient-to-b ${item.color} rounded-3xl p-5 border ${item.border} card-lift shadow-book`}
            >
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-white shadow-sm mb-3">
                {item.icon}
              </div>
              <p className="font-bold text-charcoal text-base mb-1">{item.title}</p>
              <p className="text-charcoal-light text-sm leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ④ Steps（使い方） */}
      <div className="w-full space-y-5">
        <div className="text-center space-y-1">
          <p className="text-sm font-bold text-mint-dark tracking-widest">
            3ステップで完成
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-charcoal">
            使い方はとてもかんたん
          </h2>
        </div>
        <div className="relative max-w-lg mx-auto">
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
      </div>

      {/* ⑤ Pricing（料金） */}
      <div className="w-full space-y-5">
        <div className="text-center space-y-1">
          <p className="text-sm font-bold text-sunshine-dark tracking-widest">
            料金プラン
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-charcoal">
            あなたの人生の長さに合わせて
          </h2>
        </div>
        <div className="flex flex-col sm:flex-row gap-4 items-stretch">
          {(Object.entries(PRICING_PLANS) as Array<[string, { label: string; pages: number; priceYen: number }]>).map(
            ([key, plan]) => {
              const isRecommended = key === "standard";
              return (
                <div
                  key={key}
                  className={`flex-1 relative rounded-3xl p-6 flex flex-col gap-3 card-lift transition-all duration-300 ${
                    isRecommended
                      ? "bg-gradient-to-b from-candy/20 to-lavender/10 border-2 border-candy shadow-book-hover sm:scale-105"
                      : "bg-gradient-to-b from-snow to-white border border-lavender/25 shadow-book"
                  }`}
                >
                  {isRecommended && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 bg-gradient-to-r from-candy to-coral text-white text-xs font-bold rounded-full shadow-sm whitespace-nowrap">
                      おすすめ
                    </div>
                  )}
                  <p className="font-bold text-charcoal text-lg">{plan.label}</p>
                  <p className="text-3xl font-bold text-charcoal">
                    ¥{plan.priceYen.toLocaleString()}
                    <span className="text-sm font-normal text-charcoal-light ml-1">/ 一冊</span>
                  </p>
                  <p className="text-charcoal-light text-sm">{plan.pages}ページの絵本</p>
                  <button
                    onClick={startInterview}
                    disabled={loading}
                    className={`mt-auto w-full rounded-full py-3 font-bold text-sm transition-all duration-200 disabled:opacity-50 ${
                      isRecommended ? "btn-primary py-3 text-base" : "btn-secondary"
                    }`}
                  >
                    このプランで始める
                  </button>
                </div>
              );
            }
          )}
        </div>
        <p className="text-center text-xs text-charcoal-light">
          プランはインタビュー後の画面でも選べます
        </p>
      </div>

      {/* ⑥ Use Cases（ユースケース） */}
      <div className="w-full space-y-5">
        <div className="text-center space-y-1">
          <p className="text-sm font-bold text-sky-dark tracking-widest">
            こんな方に使われています
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold text-charcoal">
            どんな人生も、絵本になる
          </h2>
        </div>
        <div className="flex flex-col sm:flex-row gap-4">
          {useCases.map((uc) => (
            <div
              key={uc.label}
              className={`flex-1 bg-gradient-to-b ${uc.color} rounded-3xl p-5 border ${uc.border} card-lift shadow-book text-center`}
            >
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-white shadow-sm mb-3">
                {uc.icon}
              </div>
              <p className="font-bold text-charcoal text-base mb-1">{uc.label}</p>
              <p className="text-charcoal-light text-sm leading-relaxed">{uc.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ⑦ Final CTA */}
      <div className="relative w-full text-center py-8 space-y-6">
        <div className="absolute inset-0 -z-10">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-48 bg-gradient-to-br from-candy/10 via-lavender/8 to-sky/8 rounded-full blur-3xl pointer-events-none" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold text-charcoal leading-snug">
            あなたの人生、語ってみませんか。
          </h2>
          <p className="text-charcoal-light text-base">
            5つの問いが、あなたの人生を絵本に変えます。
          </p>
        </div>
        <button
          onClick={startInterview}
          disabled={loading}
          className="btn-primary text-xl disabled:opacity-50 px-12"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              {spinnerSvg}
              準備しています...
            </span>
          ) : "自分の人生を絵本にする"}
        </button>
      </div>

    </div>
  );
}
