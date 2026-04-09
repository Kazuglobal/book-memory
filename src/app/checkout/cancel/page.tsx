"use client";

import { useRouter } from "next/navigation";

export default function CheckoutCancelPage() {
  const router = useRouter();

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
      <div className="text-5xl">😊</div>
      <p className="text-lg font-bold text-charcoal text-center">
        決済がキャンセルされました。
      </p>
      <p className="text-base text-charcoal-light text-center">
        いつでもプラン選択に戻って再開できます。
      </p>
      <button
        onClick={() => router.back()}
        className="btn-primary"
      >
        プラン選択に戻る
      </button>
    </div>
  );
}
