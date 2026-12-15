"use client";

import { useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useSubmitLock } from "@/hooks/useSubmitLock";
import {
  PRICING_PLANS,
  CUSTOM_PLAN_CONFIG,
  calculateCustomPriceYen,
} from "@/lib/constants";
import { getCheckoutRedirectTarget, recommendPlan } from "@/lib/checkout";
import { safeSetLocalStorage } from "@/lib/browserStorage";
import { pickText } from "@/lib/i18n";
import PurchaseLegalNotice from "@/components/PurchaseLegalNotice";
import type { PricingPlan, CheckoutPlan } from "@/lib/constants";
import { readApiResponse } from "@/lib/clientApi";
import { formatApproxUsd } from "@/lib/fxRate";
import { useUsdPerJpy } from "@/hooks/useUsdPerJpy";

const PLAN_ORDER: CheckoutPlan[] = [...Object.keys(PRICING_PLANS) as PricingPlan[], "custom"];

interface Props {
  interviewId: string;
  illustrationStyle: string;
  answerCount: number;
}

export default function PlanSelector({
  interviewId,
  illustrationStyle,
  answerCount,
}: Props) {
  const t = useTranslations("planSelect");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const format = useFormatter();
  const recommended = recommendPlan(answerCount);
  const [selected, setSelected] = useState<CheckoutPlan>(recommended);
  const [customPageCount, setCustomPageCount] = useState<number>(
    CUSTOM_PLAN_CONFIG.minPages,
  );
  const [email, setEmail] = useState("");
  const { submitting: loading, acquire, release } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  const customPrice = calculateCustomPriceYen(customPageCount);
  // English readers get an approximate dollar amount beside each yen price;
  // checkout still charges yen.
  const usdRate = useUsdPerJpy(locale === "en");
  const approxUsd = (yen: number) => {
    const amount = formatApproxUsd(yen, usdRate?.usdPerJpy);
    return amount ? (
      <span className="plan-card__approx-usd" data-testid="approx-usd">
        {t("approxUsd", { amount })}
      </span>
    ) : null;
  };

  const handlePlanKeyDown = (event: React.KeyboardEvent, plan: CheckoutPlan) => {
    const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    const next = PLAN_ORDER[(PLAN_ORDER.indexOf(plan) + direction + PLAN_ORDER.length) % PLAN_ORDER.length];
    setSelected(next);
    event.currentTarget.closest('[role="radiogroup"]')?.querySelector<HTMLElement>(`[data-plan-key="${next}"]`)?.focus();
  };

  const handleCheckout = async () => {
    if (!selected || !email.trim()) return;
    const lock = acquire();
    if (!lock) return;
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

      const json = await readApiResponse(res);
      const redirectTarget = getCheckoutRedirectTarget(json.data);

      if (redirectTarget) {
        window.location.href = redirectTarget;
        return;
      }

      if (!json.success) {
        setError(json.error || t("errors.checkoutStartFailed"));
        release(lock);
        return;
      }

      safeSetLocalStorage(
        `ehon_checkout_${interviewId}`,
        JSON.stringify({
          interviewId,
          plan: selected,
          email: email.trim(),
          ts: Date.now(),
        }),
      );

      setError(t("errors.checkoutUrlMissing"));
      release(lock);
    } catch {
      setError(tCommon("errors.network"));
      release(lock);
    }
  };

  return (
    <div className="plan-selector">
      <div className="plan-selector__grid" role="radiogroup" aria-label={t("planGroupAria")}>
        {(
          Object.entries(PRICING_PLANS) as [
            PricingPlan,
            (typeof PRICING_PLANS)[PricingPlan],
          ][]
        ).map(([key, plan]) => {
          const isSelected = selected === key;
          const isRecommended = key === recommended;

          return (
            <button
              type="button"
              key={key}
              onClick={() => setSelected(key)}
              onKeyDown={(event) => handlePlanKeyDown(event, key)}
              role="radio"
              aria-checked={isSelected}
              tabIndex={isSelected ? 0 : -1}
              data-plan-key={key}
              className={`plan-card ${isSelected ? "plan-card--selected" : ""}`}
            >
              {isRecommended && (
                <span className="plan-card__badge">
                  {t("recommendedBadge")}
                </span>
              )}
              <span className="plan-card__check" aria-hidden>
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </span>
              <span className="plan-card__name">
                {pickText(plan.label, locale)}
              </span>
              <span className="plan-card__price app-display">
                ¥{plan.priceYen.toLocaleString()}
              </span>
              {approxUsd(plan.priceYen)}
              <span className="plan-card__pages">
                {t("pagesBook", { pages: plan.pages })}
              </span>
              <span className="plan-card__note">{t(`notes.${key}`)}</span>
            </button>
          );
        })}

      <div className="plan-card--custom-wrap">
        <div
        onClick={() => setSelected("custom")}
        onKeyDown={(event) => {
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            setSelected("custom");
          } else {
            handlePlanKeyDown(event, "custom");
          }
        }}
        role="radio"
        aria-checked={selected === "custom"}
        tabIndex={selected === "custom" ? 0 : -1}
        data-plan-key="custom"
        className={`plan-card plan-card--custom ${selected === "custom" ? "plan-card--selected" : ""}`}
      >
        <span className="plan-card__check" aria-hidden>
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
        <span className="plan-card__custom-head">
          <span>
            <span className="plan-card__name">
              {t("customPlanName", {
                label: pickText(CUSTOM_PLAN_CONFIG.label, locale),
              })}
            </span>
            <span className="plan-card__pages">
              {t("customPagesRange", {
                min: CUSTOM_PLAN_CONFIG.minPages,
                max: CUSTOM_PLAN_CONFIG.maxPages,
              })}
            </span>
          </span>
          <span className="plan-card__custom-price">
            <span className="plan-card__price app-display">
              ¥{customPrice.toLocaleString()}
            </span>
            {approxUsd(customPrice)}
            <span className="plan-card__formula">
              {t("customFormula", {
                base: CUSTOM_PLAN_CONFIG.basePriceYen,
                perPage: CUSTOM_PLAN_CONFIG.perPagePriceYen,
                count: customPageCount,
              })}
            </span>
          </span>
        </span>

        </div>
        <div
          className="plan-card__slider"
        >
          <input
            type="range"
            aria-label={t("customPagesAria")}
            min={CUSTOM_PLAN_CONFIG.minPages}
            max={CUSTOM_PLAN_CONFIG.maxPages}
            value={customPageCount}
            onChange={(e) => {
              setCustomPageCount(Number(e.target.value));
              setSelected("custom");
            }}
          />
          <span className="plan-card__slider-scale">
            <span>
              {t("pageCount", { count: CUSTOM_PLAN_CONFIG.minPages })}
            </span>
            <strong>{t("pagesSelected", { count: customPageCount })}</strong>
            <span>
              {t("pageCount", { count: CUSTOM_PLAN_CONFIG.maxPages })}
            </span>
          </span>
        </div>
      </div>
      </div>

      <div className="plan-checkout">
        <label htmlFor="checkout-email" className="plan-checkout__label">
          {t("emailLabel")}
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
        <p className="plan-checkout__hint">{t("emailHint")}</p>

        {!email.trim() && (
          <p id="checkout-email-required" className="plan-checkout__hint" role="status">
            {t("emailRequiredHint")}
          </p>
        )}

        {error && <div role="alert" className="plan-checkout__error">{error}</div>}

        <button
          type="button"
          onClick={handleCheckout}
          disabled={!selected || !email.trim() || loading}
          aria-describedby={!email.trim() ? "checkout-email-required" : undefined}
          className="btn-accent plan-checkout__cta disabled:opacity-45 disabled:shadow-none"
        >
          {loading ? tCommon("checkoutRedirecting") : t("cta")}
        </button>
        <p className="plan-checkout__secure">
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          {t("secureNote")}
        </p>
        <p className="mt-2 text-center text-xs text-ink-2">{t("refundNote")}</p>
        {locale === "en" && (
          <p className="mt-2 text-center text-xs text-ink-2" data-testid="jpy-note">
            {t("jpyNote")}
            {usdRate && (
              <>
                {" "}
                {t("usdNote", {
                  date: format.dateTime(new Date(`${usdRate.date}T00:00:00Z`), {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                    timeZone: "UTC",
                  }),
                })}
              </>
            )}
          </p>
        )}
        <PurchaseLegalNotice className="mt-1" />
      </div>
    </div>
  );
}
