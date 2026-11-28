"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useSubmitLock } from "@/hooks/useSubmitLock";
import { PRICING_PLANS } from "@/lib/constants";
import type { PricingPlan } from "@/lib/constants";
import { pickText } from "@/lib/i18n";
import { getCheckoutRedirectTarget } from "@/lib/checkout";
import { readApiResponse } from "@/lib/clientApi";

type Props = {
  interviewId: string;
  illustrationStyle: string;
  plan: PricingPlan;
  seatsLeft: number;
};

// 施策5: 幹事が支払い済みのシェルフでは、参加者は決済をスキップして
// まとめ払いの1枠を使って絵本を生成できる。
export default function PackRedeemCard({
  interviewId,
  illustrationStyle,
  plan,
  seatsLeft,
}: Props) {
  const t = useTranslations("shelfPack");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const router = useRouter();
  const { submitting: loading, acquire, release } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  const planInfo = PRICING_PLANS[plan];

  const handleRedeem = async () => {
    const lock = acquire();
    if (!lock) return;
    setError(null);

    try {
      const res = await fetch("/api/shelf-packs/redeem", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewId, illustrationStyle }),
      });
      const json = await readApiResponse(res);

      // The reader already paid on Stripe for this interview: finish that
      // order instead of using a seat (UX-01).
      if (json.success && json.data?.verifySessionId) {
        router.push(
          getCheckoutRedirectTarget({ verifySessionId: json.data.verifySessionId }) ?? "/library"
        );
        return;
      }

      if (!json.success || !json.data?.bookId) {
        setError(json.error || t("errors.redeemStartFailed"));
        release(lock);
        return;
      }

      router.push(`/generate/${json.data.bookId}`);
    } catch {
      setError(tCommon("errors.networkRetry"));
      release(lock);
    }
  };

  return (
    <div className="rounded-3xl border-2 border-mint/50 bg-paper-card p-6 shadow-book">
      <p className="text-xs font-bold text-mint-dark">{t("redeem.badge")}</p>
      <h2 className="app-display mt-1 text-xl text-ink">{t("redeem.title")}</h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-2">
        {t("redeem.description", {
          planName: pickText(planInfo.label, locale),
          pages: planInfo.pages,
          seatsLeft,
        })}
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-[#c0392b]/20 bg-[#fff1ee] px-4 py-3 text-sm text-[#9d3328]">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={handleRedeem}
        disabled={loading}
        className="btn-primary mt-4 disabled:opacity-50"
      >
        {loading ? t("redeem.submitLoading") : t("redeem.submit")}
      </button>
    </div>
  );
}
