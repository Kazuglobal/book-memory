"use client";

import { useState } from "react";
import { PRICING_PLANS, CUSTOM_PLAN_CONFIG, calculateCustomPriceYen } from "@/lib/constants";
import { getCheckoutRedirectTarget, recommendPlan } from "@/lib/checkout";
import type { PricingPlan, CheckoutPlan } from "@/lib/constants";

interface Props {
  interviewId: string;
  illustrationStyle: string;
  answerCount: number;
}

const PLAN_COLORS: Record<CheckoutPlan, { bg: string; border: string; badge: string }> = {
  light: { bg: "from-mint/20 to-mint/5", border: "border-mint", badge: "bg-mint" },
  standard: { bg: "from-sky/20 to-sky/5", border: "border-sky", badge: "bg-sky" },
  premium: { bg: "from-lavender/20 to-lavender/5", border: "border-lavender", badge: "bg-lavender" },
  custom: { bg: "from-candy/20 to-candy/5", border: "border-candy", badge: "bg-candy" },
};

export default function PlanSelector({ interviewId, illustrationStyle, answerCount }: Props) {
  const [selected, setSelected] = useState<CheckoutPlan | null>(null);
  const [customPageCount, setCustomPageCount] = useState(CUSTOM_PLAN_CONFIG.minPages);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recommended = recommendPlan(answerCount);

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

      localStorage.setItem(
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {(Object.entries(PRICING_PLANS) as [PricingPlan, (typeof PRICING_PLANS)[PricingPlan]][]).map(
          ([key, plan]) => {
            const colors = PLAN_COLORS[key];
            const isSelected = selected === key;
            const isRecommended = key === recommended;

            return (
              <button
                key={key}
                onClick={() => setSelected(key)}
                className={`relative flex flex-col items-center gap-3 p-6 rounded-3xl border-3 transition-all
                  bg-gradient-to-b ${colors.bg}
                  ${isSelected
                    ? `${colors.border} shadow-book-hover scale-105`
                    : "border-transparent hover:shadow-book-hover"
                  }`}
              >
                {isRecommended && (
                  <span className={`absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-xs font-bold text-white ${colors.badge}`}>
                    おすすめ
                  </span>
                )}
                <span className="text-2xl font-bold text-charcoal">{plan.label}</span>
                <span className="text-4xl font-bold text-charcoal">
                  ¥{plan.priceYen.toLocaleString()}
                </span>
                <span className="text-base text-charcoal-light">
                  {plan.pages}ページの絵本
                </span>
              </button>
            );
          }
        )}

        {/* Custom plan card */}
        {(() => {
          const colors = PLAN_COLORS.custom;
          const isSelected = selected === "custom";
          const price = calculateCustomPriceYen(customPageCount);

          return (
            <button
              onClick={() => setSelected("custom")}
              className={`relative flex flex-col items-center gap-3 p-6 rounded-3xl border-3 transition-all
                bg-gradient-to-b ${colors.bg}
                ${isSelected
                  ? `${colors.border} shadow-book-hover scale-105`
                  : "border-transparent hover:shadow-book-hover"
                }`}
            >
              <span className="text-2xl font-bold text-charcoal">{CUSTOM_PLAN_CONFIG.label}</span>
              <span className="text-4xl font-bold text-charcoal">
                ¥{price.toLocaleString()}
              </span>
              <span className="text-base text-charcoal-light">
                {customPageCount}ページの絵本
              </span>
              {isSelected && (
                <div
                  className="w-full flex flex-col gap-1 mt-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="range"
                    min={CUSTOM_PLAN_CONFIG.minPages}
                    max={CUSTOM_PLAN_CONFIG.maxPages}
                    value={customPageCount}
                    onChange={(e) => setCustomPageCount(Number(e.target.value))}
                    className="w-full accent-candy"
                  />
                  <span className="text-xs text-charcoal-light text-center">
                    {CUSTOM_PLAN_CONFIG.minPages}〜{CUSTOM_PLAN_CONFIG.maxPages}ページ
                  </span>
                </div>
              )}
            </button>
          );
        })()}
      </div>

      {selected && (
        <div className="flex flex-col gap-3 p-4 bg-white rounded-2xl border border-sky/20">
          <label className="text-sm font-bold text-charcoal">
            メールアドレス（絵本URLの通知用）
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="your@email.com"
            className="px-4 py-2 rounded-xl border border-charcoal/20 text-base focus:outline-none focus:border-lavender/50"
          />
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
