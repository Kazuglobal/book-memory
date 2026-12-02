"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import PurchaseLegalNotice from "@/components/PurchaseLegalNotice";
import {
  PRICING_PLANS,
  CUSTOM_PLAN_CONFIG,
  calculateCustomPriceYen,
} from "@/lib/constants";
import { getCheckoutRedirectTarget } from "@/lib/checkout";
import type { PricingPlan, CheckoutPlan } from "@/lib/constants";
import { pickText } from "@/lib/i18n";
import { readApiResponse } from "@/lib/clientApi";

const PLAN_COLORS: Record<PricingPlan, string> = {
  light: "border-mint bg-mint/10",
  standard: "border-sky bg-sky/10",
  premium: "border-lavender bg-lavender/10",
};

export default function RegenerateCheckoutCard({
  bookId,
  illustrationStyle,
  isFreeBook = false,
}: {
  bookId: string;
  illustrationStyle: string;
  isFreeBook?: boolean;
}) {
  const t = useTranslations("book.regenerate");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [selected, setSelected] = useState<CheckoutPlan>("standard");
  const [customPageCount, setCustomPageCount] = useState<number>(
    CUSTOM_PLAN_CONFIG.minPages,
  );
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // This book was already made again (the API answers with that book):
  // said here with a link, rather than jumping to another book unannounced.
  const [regeneratedBookId, setRegeneratedBookId] = useState<string | null>(null);

  const customPrice = calculateCustomPriceYen(customPageCount);
  // 「有料です」の金額の目安。料金表の最安値から求めるので、価格を変えても文言はずれない。
  const minPriceYen = Math.min(...Object.values(PRICING_PLANS).map((plan) => plan.priceYen));

  // Set synchronously so a second press cannot start a second checkout.
  const submittingRef = useRef(false);

  // Coming back from Stripe with the browser's back button restores this page
  // from the back/forward cache, still showing "redirecting" (UX-01).
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      submittingRef.current = false;
      setLoading(false);
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  const handleCheckout = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError(null);
    setRegeneratedBookId(null);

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
      const json = await readApiResponse(response);
      const existingBookId = (json.data as { bookId?: string } | undefined)?.bookId;
      if (json.success && existingBookId) {
        setRegeneratedBookId(existingBookId);
        submittingRef.current = false;
        setLoading(false);
        return;
      }
      const redirectTarget = getCheckoutRedirectTarget(json.data, { regenerate: true });

      if (redirectTarget) {
        // Stay disabled while the browser leaves for Stripe.
        window.location.href = redirectTarget;
        return;
      }

      setError(json.error || t("startFailed"));
    } catch {
      setError(tCommon("errors.network"));
    }
    submittingRef.current = false;
    setLoading(false);
  };

  return (
    <div className="bg-gradient-to-br from-candy/10 via-white to-lavender/10 rounded-3xl border border-candy/20 shadow-book p-6 flex flex-col gap-5">
      <div className="space-y-1">
        <p className="text-sm font-bold text-candy-dark">
          {isFreeBook ? t("upgradeTeaser") : t("teaser")}
        </p>
        <h3 className="text-xl font-bold text-charcoal">
          {isFreeBook ? t("upgradeHeading") : t("heading")}
        </h3>
        <p className="text-sm text-charcoal-light">
          {t(isFreeBook ? "upgradeDescription" : "description", {
            minPrice: minPriceYen.toLocaleString(),
          })}
        </p>
      </div>

      {/* 固定プラン: 3 列は 390px で「スタンダー/ド」と単語の途中で折れるので、狭い画面では縦に並べる */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {(
          Object.entries(PRICING_PLANS) as [
            PricingPlan,
            (typeof PRICING_PLANS)[PricingPlan],
          ][]
        ).map(([key, plan]) => (
          <button
            key={key}
            type="button"
            aria-pressed={selected === key}
            onClick={() => setSelected(key)}
            className={`rounded-2xl border px-3 py-3 text-left transition-all ${
              selected === key
                ? `${PLAN_COLORS[key]} shadow-sm`
                : "border-charcoal/10 bg-white"
            }`}
          >
            <p className="text-sm font-bold text-charcoal">
              {pickText(plan.label, locale)}
            </p>
            <p className="text-lg font-bold text-charcoal mt-0.5">
              ¥{plan.priceYen.toLocaleString()}
            </p>
            <p className="text-xs text-charcoal-light mt-0.5">
              {t("pagesCount", { count: plan.pages })}
            </p>
          </button>
        ))}
      </div>

      {/* カスタムプラン: 選ぶボタンとスライダーは兄弟にする（ボタンの中に操作を入れない） */}
      <div
        className={`w-full p-4 rounded-2xl border-2 transition-all bg-candy/5
          ${selected === "custom" ? "border-candy shadow-sm" : "border-charcoal/10"}`}
      >
        <button
          type="button"
          aria-pressed={selected === "custom"}
          onClick={() => setSelected("custom")}
          className="w-full text-left flex items-center justify-between mb-3"
        >
          <div>
            <p className="text-sm font-bold text-charcoal">
              {t("customPlanName", {
                label: pickText(CUSTOM_PLAN_CONFIG.label, locale),
              })}
            </p>
            <p className="text-xs text-charcoal-light mt-0.5">
              {t("pageRange", {
                min: CUSTOM_PLAN_CONFIG.minPages,
                max: CUSTOM_PLAN_CONFIG.maxPages,
              })}
            </p>
          </div>
          <div className="text-right">
            <p className="text-lg font-bold text-charcoal">
              ¥{customPrice.toLocaleString()}
            </p>
            <p className="text-xs text-charcoal-light mt-0.5">
              ¥{CUSTOM_PLAN_CONFIG.basePriceYen} + ¥
              {CUSTOM_PLAN_CONFIG.perPagePriceYen} × {customPageCount}p
            </p>
          </div>
        </button>

        <div className="flex flex-col gap-1.5">
          {/* h-11: the 8px track was below the 24px minimum target (axe target-size). */}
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
            className="w-full accent-candy h-11 cursor-pointer"
          />
          <div className="flex justify-between text-xs text-charcoal-light">
            <span>{CUSTOM_PLAN_CONFIG.minPages}p</span>
            <span className="font-bold text-candy-dark">
              {t("pagesSelected", { count: customPageCount })}
            </span>
            <span>{CUSTOM_PLAN_CONFIG.maxPages}p</span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <label
          htmlFor="regen-email"
          className="text-sm font-bold text-charcoal"
        >
          {t("emailLabel")}
        </label>
        <input
          id="regen-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="your@email.com"
          className="w-full px-4 py-3 rounded-2xl border border-charcoal/15 bg-white focus:outline-hidden focus:border-lavender"
        />
        <p className="text-xs text-charcoal-light/80">{t("emailNote")}</p>
      </div>

      {error && (
        <div role="alert" className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-sm border border-candy/20">
          {error}
        </div>
      )}

      {regeneratedBookId && (
        <div role="status" className="rounded-2xl border border-line bg-paper-card px-4 py-3 text-sm text-ink-2">
          {t("alreadyRegenerated")}{" "}
          <a href={`/book/${regeneratedBookId}`} className="inline-flex min-h-11 items-center font-bold text-ink underline">
            {t("openRegenerated")}
          </a>
        </div>
      )}

      <button
        type="button"
        onClick={handleCheckout}
        disabled={loading || !email.trim()}
        className="btn-primary disabled:opacity-50 self-start"
      >
        {loading
          ? tCommon("checkoutRedirecting")
          : isFreeBook
            ? t("upgradeProceed")
            : t("proceed")}
      </button>
      <PurchaseLegalNotice align="left" />
    </div>
  );
}
