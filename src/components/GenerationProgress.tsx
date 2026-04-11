"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { SpinnerIcon } from "@/components/Icons";

interface PageStatus {
  pageIndex: number;
  imageStatus: string;
}

interface Props {
  bookId: string;
}

const PAGE_COLORS = [
  { done: "bg-candy text-white", active: "bg-candy/20 text-candy" },
  { done: "bg-sunshine text-charcoal", active: "bg-sunshine/20 text-sunshine-dark" },
  { done: "bg-mint text-white", active: "bg-mint/20 text-mint-dark" },
  { done: "bg-sky text-white", active: "bg-sky/20 text-sky-dark" },
  { done: "bg-lavender text-white", active: "bg-lavender/20 text-lavender-dark" },
  { done: "bg-coral text-white", active: "bg-coral/20 text-coral-dark" },
];

export default function GenerationProgress({ bookId }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<string>("generating");
  const [pages, setPages] = useState<PageStatus[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/books/${bookId}/status`);
        const json = await res.json();
        if (!json.success) return;

        setStatus(json.data.status);
        setPages(json.data.pages);

        if (json.data.status === "completed" || json.data.status === "partial") {
          clearInterval(interval);
          setTimeout(() => router.push(`/book/${bookId}`), 1500);
        } else if (json.data.status === "failed") {
          clearInterval(interval);
          // 生成失敗時はページ遷移せず、エラーメッセージをそのまま表示する
        }
      } catch {
        setError("通信エラーが発生しました");
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [bookId, router]);

  const completedCount = pages.filter(
    (p) => p.imageStatus === "completed" || p.imageStatus === "failed"
  ).length;
  const totalCount = pages.length || 1;
  const progressPercent = Math.round((completedCount / totalCount) * 100);

  return (
    <div className="flex flex-col items-center gap-8 py-12">
      <div className="relative">
        <SpinnerIcon className="w-16 h-16 text-candy animate-spin-slow" />
        <div className="absolute inset-0 flex items-center justify-center text-2xl">
          🎨
        </div>
      </div>

      <h2 className="text-2xl font-bold text-charcoal text-center">
        {status === "completed"
          ? "絵本ができあがりました！ 🎉"
          : status === "partial"
          ? "絵本ができました（一部画像なし）"
          : status === "failed"
          ? "絵本の生成に失敗しました"
          : "絵本をつくっています..."}
      </h2>

      <p className="text-charcoal-light text-center">
        {status === "completed" || status === "partial"
          ? "まもなく絵本を表示します"
          : status === "failed"
          ? "もう一度お試しください"
          : "イラストを描いています。少しお待ちください。"}
      </p>

      {/* Progress bar */}
      <div className="w-full max-w-sm">
        <div className="h-4 bg-charcoal/5 rounded-full overflow-hidden">
          <div
            className="h-full progress-rainbow rounded-full transition-all duration-700"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <p className="text-center text-sm text-charcoal-light mt-2 font-bold">
          {completedCount} / {pages.length} ページ
        </p>
      </div>

      {/* Page status indicators */}
      <div className="flex gap-2">
        {pages.map((p) => {
          const colorSet = PAGE_COLORS[p.pageIndex % PAGE_COLORS.length];
          return (
            <div
              key={p.pageIndex}
              className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold transition-all
                ${
                  p.imageStatus === "completed"
                    ? colorSet.done
                    : p.imageStatus === "generating"
                    ? `${colorSet.active} animate-pulse`
                    : p.imageStatus === "failed"
                    ? "bg-candy/10 text-candy"
                    : "bg-charcoal/5 text-charcoal-light"
                }`}
            >
              {p.pageIndex + 1}
            </div>
          );
        })}
      </div>

      {error && (
        <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-base border border-candy/20">
          {error}
        </div>
      )}
    </div>
  );
}
