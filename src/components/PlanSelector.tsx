"use client";

import { useState } from "react";
import { PRICING_PLANS, CUSTOM_PLAN_CONFIG, calculateCustomPriceYen } from "@/lib/constants";
import { getCheckoutRedirectTarget, recommendPlan } from "@/lib/checkout";
import { safeSetLocalStorage } from "@/lib/browserStorage";
import type { PricingPlan, CheckoutPlan } from "@/lib/constants";

interface Props {
  interviewId: string;
  illustrationStyle: string;
  answerCount: number;
}

const PLAN_COLORS: Record<PricingPlan, { bg: string; border: string; badge: string }> = {
  light:    { bg: "from-mint/20 to-mint/5",       border: "border-mint",     badge: "bg-mint" },
  standard: { bg: "from-sky/20 to-sky/5",         border: "border-sky",      badge: "bg-sky" },
  premium:  { bg: "from-lavender/20 to-lavender/5", border: "border-lavender", badge: "bg-lavender" },
};

export default function PlanSelector({ interviewId, illustrationStyle, answerCount }: Props) {
  const [selected, setSelected] = useState<CheckoutPlan | null>(null);
  const [customPageCount, setCustomPageCount] = useState<number>(CUSTOM_PLAN_CONFIG.minPages);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recommended = recommendPlan(answerCount);
  const customPrice = calculateCustomPriceYen(customPageCount);

  const handleCheckout = async () => {
    if (!selected || !email.trim()) return;
    setLoading(true);
    setError(null);

    try {
      const body: Record<string, unknown> = {
        interviewId,
        illustrationStyle,
        plan: selected,
        email: email.trim(),
      };

      if (selected === "custom") {
        body.customPageCount = customPageCount;
      }

      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const json = await res.json();
      const redirectTarget = getCheckoutRedirectTarget(json.data);

      if (redirectTarget) {
        window.location.href = redirectTarget;
        return;
      }

      if (!json.success) {
        setError(json.error || "決済開始に失敗しました");
        setLoading(false);
        return;
      }

      safeSetLocalStorage(
        `ehon_checkout_${interviewId}`,
        JSON.stringify({ interviewId, plan: selected, email: email.trim(), ts: Date.now() })
      );

      setError("決済URLの取得に失敗しました");
      setLoading(false);
    } catch {
      setError("通信エラーが発生しました");
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">

      {/* 固定プラン */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {(Object.entries(PRICING_PLANS) as [PricingPlan, (typeof PRICING_PLANS)[PricingPlan]][]).map(
          ([key, plan]) => {
            const colors = PLAN_COLORS[key];
            const isSelected = selected === key;
            const isRecommended = key === recommended;

            return (
              <button
                key={key}
                onClick={() => setSelected(key)}
                className={`relative flex flex-col items-center gap-2 p-6 rounded-3xl border-2 transition-all
                  bg-gradient-to-b ${colors.bg}
                  ${isSelected
                    ? `${colors.border} shadow-book-hover scale-[1.03]`
                    : "border-transparent hover:shadow-book"
                  }`}
              >
                {isRecommended && (
                  <span className={`absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-xs font-bold text-white ${colors.badge}`}>
                    おすすめ
                  </span>
                )}
                <span className="text-lg font-bold text-charcoal">{plan.label}</span>
                <span className="text-4xl font-bold text-charcoal">
                  ¥{plan.priceYen.toLocaleString()}
                </span>
                <span className="text-sm text-charcoal-light">{plan.pages}ページの絵本</span>
              </button>
            );
          }
        )}
      </div>

      {/* カスタムプラン */}
      <button
        onClick={() => setSelected("custom")}
        className={`w-full text-left p-5 rounded-3xl border-2 transition-all bg-gradient-to-b from-candy/15 to-candy/5
          ${selected === "custom"
            ? "border-candy shadow-book-hover"
            : "border-transparent hover:shadow-book"
          }`}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <span className="text-lg font-bold text-charcoal">{CUSTOM_PLAN_CONFIG.label}プラン</span>
            <p className="text-sm text-charcoal-light mt-0.5">
              {CUSTOM_PLAN_CONFIG.minPages}〜{CUSTOM_PLAN_CONFIG.maxPages}ページ、自由に設定
            </p>
          </div>
          <div className="text-right">
            <span className="text-3xl font-bold text-charcoal">¥{customPrice.toLocaleString()}</span>
            <p className="text-xs text-charcoal-light mt-0.5">
              ¥{CUSTOM_PLAN_CONFIG.basePriceYen} + ¥{CUSTOM_PLAN_CONFIG.perPagePriceYen} × {customPageCount}ページ
            </p>
          </div>
        </div>

        <div
          className="flex flex-col gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            aria-label="カスタムプランのページ数"
            min={CUSTOM_PLAN_CONFIG.minPages}
            max={CUSTOM_PLAN_CONFIG.maxPages}
            value={customPageCount}
            onChange={(e) => {
              setCustomPageCount(Number(e.target.value));
              setSelected("custom");
            }}
            className="w-full accent-candy h-2 cursor-pointer"
          />
          <div className="flex justify-between text-xs text-charcoal-light px-0.5">
            <span>{CUSTOM_PLAN_CONFIG.minPages}ページ</span>
            <span className="font-bold text-candy-dark">{customPageCount}ページ選択中</span>
            <span>{CUSTOM_PLAN_CONFIG.maxPages}ページ</span>
          </div>
        </div>
      </button>

      {/* メールアドレス */}
      {selected && (
        <div className="flex flex-col gap-3 p-4 bg-white rounded-2xl border border-sky/20">
          <label htmlFor="checkout-email" className="text-sm font-bold text-charcoal">
            メールアドレス（決済確認用）
          </label>
          <input
            id="checkout-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="your@email.com"
            className="px-4 py-2 rounded-xl border border-charcoal/20 text-base focus:outline-none focus:border-lavender/50"
          />
          <p className="text-xs text-charcoal-light/80">
            絵本の編集は作成したブラウザで続きます。読む相手には、完成後に発行する共有リンクを使ってください。
          </p>
        </div>
      )}

      {error && (
        <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-base border border-candy/20">
          {error}
        </div>
      )}

      <button
        onClick={handleCheckout}
        disabled={!selected || !email.trim() || loading}
        className="btn-primary text-xl self-center disabled:opacity-50"
      >
        {loading ? "決済ページへ移動中..." : "お支払いへ進む"}
      </button>
    </div>
  );
}
