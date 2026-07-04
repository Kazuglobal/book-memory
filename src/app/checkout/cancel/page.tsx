"use client";

import { useRouter } from "next/navigation";

export default function CheckoutCancelPage() {
  const router = useRouter();

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center">
      <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-paper-deep text-ink-3">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 12a9 9 0 1 0 9-9" /><polyline points="3 4 3 12 11 12" />
        </svg>
      </span>
      <h1 className="app-display text-2xl text-ink">お支払いを中断しました</h1>
      <p className="text-sm text-ink-2 leading-relaxed max-w-sm">
        インタビューの内容はそのまま残っています。いつでもプラン選択に戻って再開できます。
      </p>
      <button onClick={() => router.back()} className="btn-primary mt-2">
        プラン選択に戻る
      </button>
    </div>
  );
}
