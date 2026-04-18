"use client";

import { useState } from "react";
import { PRICING_PLANS, CUSTOM_PLAN_CONFIG, calculateCustomPriceYen } from "@/lib/constants";
import { getCheckoutRedirectTarget } from "@/lib/checkout";
import type { PricingPlan, CheckoutPlan } from "@/lib/constants";

const PLAN_COLORS: Record<CheckoutPlan, string> = {
  light: "border-mint bg-mint/10",
  standard: "border-sky bg-sky/10",
  premium: "border-lavender bg-lavender/10",
  custom: "border-candy bg-candy/10",
};

export default function RegenerateCheckoutCard({
  bookId,
  illustrationStyle,
}: {
  bookId: string;
  illustrationStyle: string;
}) {
  const [selected, setSelected] = useState<CheckoutPlan>("standard");
  const [customPageCount, setCustomPageCount] = useState(CUSTOM_PLAN_CONFIG.minPages);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCheckout = async () => {
    setLoading(true);
    setError(null);

    try {
      const body: Record<string, unknown> = {
        type: "regenerate",
        bookId,
        illustrationStyle,
        plan: selected,
        email: email.trim(),
      };

      if (selected === "custom") {
        body.customPageCount = customPageCount;
      }

      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      const redirectTarget = getCheckoutRedirectTarget(json.data);

      if (redirectTarget) {
        window.location.href = redirectTarget;
        return;
      }

      setError(json.error || "再生成の決済開始に失敗しました");
    } catch {
      setError("通信エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-candy/10 via-white to-lavender/10 rounded-3xl border border-candy/20 shadow-book p-6 flex flex-col gap-5">
      <div className="space-y-1">
        <p className="text-sm font-bold text-candy-dark">気に入らない？</p>
        <h3 className="text-xl font-bold text-charcoal">この絵本を再生成する</h3>
        <p className="text-sm text-charcoal-light">
          旧版は残したまま、新しい版を作成します。完成後に本棚表示が切り替わります。
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(Object.entries(PRICING_PLANS) as [PricingPlan, (typeof PRICING_PLANS)[PricingPlan]][]).map(
          ([key, plan]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSelected(key)}
              className={`rounded-2xl border px-4 py-4 text-left transition-all ${
                selected === key ? `${PLAN_COLORS[key]} shadow-sm` : "border-charcoal/10 bg-white"
              }`}
            >
              <p className="text-sm font-bold text-charcoal">{plan.label}</p>
              <p className="text-xl font-bold text-charcoal mt-1">¥{plan.priceYen}</p>
              <p className="text-xs text-charcoal-light mt-1">{plan.pages}ページ</p>
            </button>
          )
        )}

        {/* Custom plan card */}
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setSelected("custom")}
            className={`rounded-2xl border px-4 py-4 text-left transition-all ${
              selected === "custom"
                ? `${PLAN_COLORS.custom} shadow-sm`
                : "border-charcoal/10 bg-white"
            }`}
          >
            <p className="text-sm font-bold text-charcoal">{CUSTOM_PLAN_CONFIG.label}</p>
            <p className="text-xl font-bold text-charcoal mt-1">
              ¥{calculateCustomPriceYen(customPageCount).toLocaleString()}
            </p>
            <p className="text-xs text-charcoal-light mt-1">{customPageCount}ページ</p>
          </button>
          {selected === "custom" && (
            <div
              className="flex flex-col gap-1 px-1"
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
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor="regen-email" className="text-sm font-bold text-charcoal">
          メールアドレス
        </label>
        <input
          id="regen-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="your@email.com"
          className="w-full px-4 py-3 rounded-2xl border border-charcoal/15 bg-white focus:outline-none focus:border-lavender"
        />
      </div>

      {error && (
        <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-sm border border-candy/20">
          {error}
        </div>
      )}

      <button
        type="button"
        onClick={handleCheckout}
        disabled={loading || !email.trim()}
        className="btn-primary disabled:opacity-50 self-start"
      >
        {loading ? "決済ページへ移動中..." : "再生成の決済へ進む"}
      </button>
    </div>
  );
}
