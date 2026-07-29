"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PRICING_PLANS } from "@/lib/constants";
import type { PricingPlan } from "@/lib/constants";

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
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const planInfo = PRICING_PLANS[plan];

  const handleRedeem = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/shelf-packs/redeem", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewId, illustrationStyle }),
      });
      const json = await res.json();

      if (!json.success || !json.data?.bookId) {
        setError(json.error || "絵本の生成を開始できませんでした");
        setLoading(false);
        return;
      }

      router.push(`/generate/${json.data.bookId}`);
    } catch {
      setError("通信エラーが発生しました。もう一度お試しください。");
      setLoading(false);
    }
  };

  return (
    <div className="rounded-3xl border-2 border-mint/50 bg-paper-card p-6 shadow-book">
      <p className="text-xs font-bold text-mint-dark">幹事支払い済み</p>
      <h2 className="app-display mt-1 text-xl text-ink">
        この本棚は、まとめ払いで作れます
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-2">
        幹事が{planInfo.label.ja}プラン（{planInfo.pages}ページ）を人数分支払い済みです。
        あなたの支払いは不要で、残り{seatsLeft}枠です。
      </p>
      {error && (
        <p className="mt-3 rounded-xl border border-[#c0392b]/20 bg-[#fff1ee] px-4 py-3 text-sm text-[#9d3328]">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={handleRedeem}
        disabled={loading}
        className="btn-primary mt-4 disabled:opacity-50"
      >
        {loading ? "絵本の生成を開始しています..." : "無料で絵本をつくる（まとめ払いを使う）"}
      </button>
    </div>
  );
}
