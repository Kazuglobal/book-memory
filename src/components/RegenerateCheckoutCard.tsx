"use client";

import { useState } from "react";
import { PRICING_PLANS, CUSTOM_PLAN_CONFIG, calculateCustomPriceYen } from "@/lib/constants";
import { getCheckoutRedirectTarget } from "@/lib/checkout";
import type { PricingPlan, CheckoutPlan } from "@/lib/constants";

const PLAN_COLORS: Record<PricingPlan, string> = {
  light:    "border-mint bg-mint/10",
  standard: "border-sky bg-sky/10",
  premium:  "border-lavender bg-lavender/10",
};

export default function RegenerateCheckoutCard({
  bookId,
  illustrationStyle,
}: {
  bookId: string;
  illustrationStyle: string;
}) {
  const [selected, setSelected] = useState<CheckoutPlan>("standard");
  const [customPageCount, setCustomPageCount] = useState<number>(CUSTOM_PLAN_CONFIG.minPages);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customPrice = calculateCustomPriceYen(customPageCount);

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

      {/* 固定プラン */}
      <div className="grid grid-cols-3 gap-2">
        {(Object.entries(PRICING_PLANS) as [PricingPlan, (typeof PRICING_PLANS)[PricingPlan]][]).map(
          ([key, plan]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSelected(key)}
              className={`rounded-2xl border px-3 py-3 text-left transition-all ${
                selected === key ? `${PLAN_COLORS[key]} shadow-sm` : "border-charcoal/10 bg-white"
              }`}
            >
              <p className="text-sm font-bold text-charcoal">{plan.label.ja}</p>
              <p className="text-lg font-bold text-charcoal mt-0.5">¥{plan.priceYen.toLocaleString()}</p>
              <p className="text-xs text-charcoal-light mt-0.5">{plan.pages}ページ</p>
            </button>
          )
        )}
      </div>

      {/* カスタムプラン */}
      <button
        type="button"
        onClick={() => setSelected("custom")}
        className={`w-full text-left p-4 rounded-2xl border-2 transition-all bg-candy/5
          ${selected === "custom" ? "border-candy shadow-sm" : "border-charcoal/10"}`}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-sm font-bold text-charcoal">{CUSTOM_PLAN_CONFIG.label.ja}プラン</p>
            <p className="text-xs text-charcoal-light mt-0.5">
              {CUSTOM_PLAN_CONFIG.minPages}〜{CUSTOM_PLAN_CONFIG.maxPages}ページ
            </p>
          </div>
          <div className="text-right">
            <p className="text-lg font-bold text-charcoal">¥{customPrice.toLocaleString()}</p>
            <p className="text-xs text-charcoal-light mt-0.5">
              ¥{CUSTOM_PLAN_CONFIG.basePriceYen} + ¥{CUSTOM_PLAN_CONFIG.perPagePriceYen} × {customPageCount}p
            </p>
          </div>
        </div>

        <div
          className="flex flex-col gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            min={CUSTOM_PLAN_CONFIG.minPages}
            max={CUSTOM_PLAN_CONFIG.maxPages}
            value={customPageCount}
            onChange={(e) => {
              setCustomPageCount(Number(e.target.value));
              setSelected("custom");
            }}
            className="w-full accent-candy h-2 cursor-pointer"
          />
          <div className="flex justify-between text-xs text-charcoal-light">
            <span>{CUSTOM_PLAN_CONFIG.minPages}p</span>
            <span className="font-bold text-candy-dark">{customPageCount}ページ選択中</span>
            <span>{CUSTOM_PLAN_CONFIG.maxPages}p</span>
          </div>
        </div>
      </button>

      <div className="space-y-2">
        <label htmlFor="regen-email" className="text-sm font-bold text-charcoal">
          メールアドレス（決済確認用）
        </label>
        <input
          id="regen-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="your@email.com"
          className="w-full px-4 py-3 rounded-2xl border border-charcoal/15 bg-white focus:outline-none focus:border-lavender"
        />
        <p className="text-xs text-charcoal-light/80">
          再生成後の編集は、このブラウザのまま続きます。読む相手には、完成後に発行する共有リンクを使ってください。
        </p>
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
