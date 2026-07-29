"use client";

import { useState } from "react";
import { PRICING_PLANS, SHELF_PACK_CONFIG } from "@/lib/constants";
import type { PricingPlan } from "@/lib/constants";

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
        setError(json.error || "決済を開始できませんでした");
        return;
      }

      window.location.href = json.data.checkoutUrl;
    } catch {
      setError("通信エラーが発生しました");
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-bold text-charcoal">幹事まとめ払い（人数パック）</p>
        <p className="mt-1 text-xs leading-relaxed text-charcoal-light">
          人数分をまとめて前払いすると、参加者は決済なしで絵本を作れます。会費に含める運用がおすすめです。
        </p>
      </div>

      {paidPacks.length > 0 && (
        <ul className="space-y-2">
          {paidPacks.map((pack) => (
            <li
              key={pack.id}
              className="rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
            >
              <span className="font-bold">
                {PRICING_PLANS[pack.plan as PricingPlan]?.label.ja ?? pack.plan}プラン
              </span>
              {" ・ "}
              残り{pack.seatsTotal - pack.seatsUsed}枠（{pack.seatsUsed}/{pack.seatsTotal}人が使用済み）
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handlePurchase} className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-xs font-bold text-charcoal">
            プラン
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as PricingPlan)}
              className="rounded-2xl border border-charcoal/15 bg-snow px-3 py-2.5 text-sm font-normal"
            >
              {PLAN_KEYS.map((key) => (
                <option key={key} value={key}>
                  {PRICING_PLANS[key].label.ja}（{PRICING_PLANS[key].pages}ページ ¥
                  {PRICING_PLANS[key].priceYen.toLocaleString()}）
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-bold text-charcoal">
            人数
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
            領収メール送付先
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="kanji@example.com"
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
            ? "決済ページへ移動中..."
            : `${seats}人分をまとめて支払う（¥${totalYen.toLocaleString()}）`}
        </button>
      </form>
    </div>
  );
}
