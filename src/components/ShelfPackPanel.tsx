"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PRICING_PLANS, SHELF_PACK_CONFIG } from "@/lib/constants";
import type { PricingPlan } from "@/lib/constants";
import { pickText } from "@/lib/i18n";

export type ShelfPackSummary = {
  id: string;
  plan: string;
  seatsTotal: number;
  seatsUsed: number;
  status: string;
};

type Props = {
  shelfId: string;
  packs: ShelfPackSummary[];
};

const PLAN_KEYS = Object.keys(PRICING_PLANS) as PricingPlan[];

// 施策5: 幹事まとめ払い。幹事が人数分のプランを前払いすると、
// 参加者はプラン選択画面で決済なしに絵本を作れる。
export default function ShelfPackPanel({ shelfId, packs }: Props) {
  const t = useTranslations("shelfPack");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [plan, setPlan] = useState<PricingPlan>("standard");
  const [seats, setSeats] = useState(10);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paidPacks = packs.filter((pack) => pack.status === "paid");
  const totalYen = PRICING_PLANS[plan].priceYen * seats;

  const handlePurchase = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/shelves/${shelfId}/pack`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, seats, email }),
      });
      const json = await res.json();

      if (!json.success || !json.data?.checkoutUrl) {
        setError(json.error || t("errors.checkoutStartFailed"));
        return;
      }

      window.location.href = json.data.checkoutUrl;
    } catch {
      setError(tCommon("errors.network"));
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-bold text-charcoal">{t("panel.title")}</p>
        <p className="mt-1 text-xs leading-relaxed text-charcoal-light">
          {t("panel.description")}
        </p>
        <p className="mt-2 rounded-xl border border-amber-300/50 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
          {t("panel.accessNote")}
        </p>
      </div>

      {paidPacks.length > 0 && (
        <ul className="space-y-2">
          {paidPacks.map((pack) => {
            const planDef = PRICING_PLANS[pack.plan as PricingPlan];
            const planName = planDef
              ? pickText(planDef.label, locale)
              : pack.plan;
            return (
              <li
                key={pack.id}
                className="rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
              >
                {t.rich("panel.paidPackSummary", {
                  planName,
                  seatsLeft: pack.seatsTotal - pack.seatsUsed,
                  seatsUsed: pack.seatsUsed,
                  seatsTotal: pack.seatsTotal,
                  plan: (chunks) => (
                    <span className="font-bold">{chunks}</span>
                  ),
                })}
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={handlePurchase} className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-xs font-bold text-charcoal">
            {t("panel.planLabel")}
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as PricingPlan)}
              className="rounded-2xl border border-charcoal/15 bg-snow px-3 py-2.5 text-sm font-normal"
            >
              {PLAN_KEYS.map((key) => (
                <option key={key} value={key}>
                  {t("panel.planOption", {
                    planName: pickText(PRICING_PLANS[key].label, locale),
                    pages: PRICING_PLANS[key].pages,
                    price: PRICING_PLANS[key].priceYen,
                  })}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold text-charcoal">
            {t("panel.seatsLabel")}
            <input
              type="number"
              min={SHELF_PACK_CONFIG.minSeats}
              max={SHELF_PACK_CONFIG.maxSeats}
              value={seats}
              onChange={(e) => setSeats(Number(e.target.value))}
              className="w-24 rounded-2xl border border-charcoal/15 bg-snow px-3 py-2.5 text-sm font-normal"
            />
          </label>
          <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-bold text-charcoal">
            {t("panel.emailLabel")}
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("panel.emailPlaceholder")}
              className="rounded-2xl border border-charcoal/15 bg-snow px-3 py-2.5 text-sm font-normal"
            />
          </label>
        </div>

        {error && (
          <p className="rounded-2xl border border-candy/20 bg-candy/10 px-4 py-3 text-sm text-candy-dark">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading || !email.trim()}
          className="btn-primary self-start text-sm disabled:opacity-50"
        >
          {loading
            ? tCommon("checkoutRedirecting")
            : t("panel.submit", { seats, total: totalYen })}
        </button>
      </form>
    </div>
  );
}
