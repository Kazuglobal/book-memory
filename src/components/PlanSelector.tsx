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

const PLAN_NOTES: Record<PricingPlan, string> = {
  light: "気軽に一冊、贈り物にも",
  standard: "思い出をひととおり収める定番",
  premium: "じっくり読み応えのある一冊",
};

export default function PlanSelector({ interviewId, illustrationStyle, answerCount }: Props) {
  const recommended = recommendPlan(answerCount);
  const [selected, setSelected] = useState<CheckoutPlan>(recommended);
  const [customPageCount, setCustomPageCount] = useState<number>(CUSTOM_PLAN_CONFIG.minPages);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="plan-selector">
      <div className="plan-selector__grid">
        {(Object.entries(PRICING_PLANS) as [PricingPlan, (typeof PRICING_PLANS)[PricingPlan]][]).map(
          ([key, plan]) => {
            const isSelected = selected === key;
            const isRecommended = key === recommended;

            return (
              <button
                type="button"
                key={key}
                onClick={() => setSelected(key)}
                aria-pressed={isSelected}
                className={`plan-card ${isSelected ? "plan-card--selected" : ""}`}
              >
                {isRecommended && (
                  <span className="plan-card__badge">回答数におすすめ</span>
                )}
                <span className="plan-card__check" aria-hidden>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <span className="plan-card__name">{plan.label.ja}</span>
                <span className="plan-card__price app-display">
                  ¥{plan.priceYen.toLocaleString()}
                </span>
                <span className="plan-card__pages">{plan.pages}ページの絵本</span>
                <span className="plan-card__note">{PLAN_NOTES[key]}</span>
              </button>
            );
          }
        )}
      </div>

      <button
        type="button"
        onClick={() => setSelected("custom")}
        aria-pressed={selected === "custom"}
        className={`plan-card plan-card--custom ${selected === "custom" ? "plan-card--selected" : ""}`}
      >
        <span className="plan-card__check" aria-hidden>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
        <span className="plan-card__custom-head">
          <span>
            <span className="plan-card__name">{CUSTOM_PLAN_CONFIG.label.ja}プラン</span>
            <span className="plan-card__pages">
              {CUSTOM_PLAN_CONFIG.minPages}〜{CUSTOM_PLAN_CONFIG.maxPages}ページ、自由に設定
            </span>
          </span>
          <span className="plan-card__custom-price">
            <span className="plan-card__price app-display">¥{customPrice.toLocaleString()}</span>
            <span className="plan-card__formula">
              ¥{CUSTOM_PLAN_CONFIG.basePriceYen.toLocaleString()} + ¥
              {CUSTOM_PLAN_CONFIG.perPagePriceYen.toLocaleString()} × {customPageCount}ページ
            </span>
          </span>
        </span>

        <span className="plan-card__slider" onClick={(e) => e.stopPropagation()}>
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
          />
          <span className="plan-card__slider-scale">
            <span>{CUSTOM_PLAN_CONFIG.minPages}ページ</span>
            <strong>{customPageCount}ページ選択中</strong>
            <span>{CUSTOM_PLAN_CONFIG.maxPages}ページ</span>
          </span>
        </span>
      </button>

      <div className="plan-checkout">
        <label htmlFor="checkout-email" className="plan-checkout__label">
          メールアドレス（購入確認用）
        </label>
        <input
          id="checkout-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="your@email.com"
          autoComplete="email"
          className="plan-checkout__input"
        />
        <p className="plan-checkout__hint">
          購入の控えと復元用リンクをお送りします。絵本の編集はこのブラウザで続き、読む相手には完成後の共有リンクを渡せます。
        </p>

        {error && <div className="plan-checkout__error">{error}</div>}

        <button
          type="button"
          onClick={handleCheckout}
          disabled={!selected || !email.trim() || loading}
          className="btn-accent plan-checkout__cta disabled:opacity-45 disabled:shadow-none"
        >
          {loading ? "決済ページへ移動中..." : "お支払いへ進む"}
        </button>
        <p className="plan-checkout__secure">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          </svg>
          Stripeの安全な決済ページに移動します
        </p>
        <p className="mt-2 text-center text-xs text-ink-3">
          生成に失敗した場合は自動的に返金されます。
        </p>
        <p className="mt-1 text-center text-xs text-ink-3">
          <a href="/legal/tokusho" className="underline" target="_blank" rel="noreferrer">
            特定商取引法に基づく表記
          </a>
          {" ・ "}
          <a href="/legal/privacy" className="underline" target="_blank" rel="noreferrer">
            プライバシーポリシー
          </a>
        </p>
      </div>
    </div>
  );
}
