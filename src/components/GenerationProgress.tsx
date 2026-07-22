"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import GenerationBookStage from "@/components/GenerationBookStage";
import type { GenerationStatusPayload } from "@/lib/generationStatus";

interface Props {
  bookId: string;
}

const INITIAL_GENERATION_STATUS: GenerationStatusPayload = {
  status: "generating",
  phase: "writing",
  totalPages: 0,
  completedPages: 0,
  failedPages: 0,
  activePages: 0,
  progressPercent: 10,
  startedAt: "",
  pages: [],
};

export default function GenerationProgress({ bookId }: Props) {
  const router = useRouter();
  const [generation, setGeneration] = useState<GenerationStatusPayload>(
    INITIAL_GENERATION_STATUS
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let redirectId: ReturnType<typeof setTimeout> | null = null;

    const stopPolling = () => {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    const poll = async () => {
      try {
        const res = await fetch(`/api/books/${bookId}/status`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (cancelled) {
          return;
        }

        if (!json.success) {
          setError(json.error ?? "生成状況を確認できませんでした");
          return;
        }

        const nextGeneration = json.data as GenerationStatusPayload;
        setGeneration(nextGeneration);
        setError(null);

        if (
          nextGeneration.status === "completed" ||
          nextGeneration.status === "partial"
        ) {
          stopPolling();
          redirectId = setTimeout(() => {
            if (!cancelled) {
              router.push(`/book/${bookId}`);
            }
          }, 1500);
        } else if (nextGeneration.status === "failed") {
          stopPolling();
        }
      } catch {
        if (!cancelled) {
          setError("通信エラーが発生しました");
        }
      }
    };

    void poll();
    intervalId = setInterval(poll, 2500);

    return () => {
      cancelled = true;
      stopPolling();
      if (redirectId) {
        clearTimeout(redirectId);
      }
    };
  }, [bookId, router]);

  const estimatedRemainingLabel = useMemo(
    () => getEstimatedRemainingLabel(generation),
    [generation]
  );

  return (
    <div className="flex flex-col items-center gap-5 py-2 sm:py-6">
      <GenerationBookStage
        phase={generation.phase}
        progressPercent={generation.progressPercent}
        totalPages={generation.totalPages}
        completedPages={generation.completedPages}
        failedPages={generation.failedPages}
        activePages={generation.activePages}
        pages={generation.pages}
        title={getStageTitle(generation)}
        description={getStageDescription(generation)}
        estimatedRemainingLabel={estimatedRemainingLabel}
      />

      {generation.status === "generating" && generation.phase !== "failed" && (
        <p className="w-full max-w-md text-center text-sm text-ink-3 leading-relaxed">
          この画面を閉じても大丈夫です。生成はそのまま続き、あとで{" "}
          <Link href="/library" className="underline">
            マイライブラリ
          </Link>
          から開けます。万一生成に失敗した場合は自動的に返金されます。
        </p>
      )}

      {generation.phase === "failed" && (
        <div className="w-full max-w-md rounded-lg border border-candy/20 bg-candy/10 px-5 py-4 text-center">
          <p className="text-base font-bold text-candy-dark">
            生成を完了できませんでした。決済状況を確認し、必要に応じて返金処理へ進みます。
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              onClick={() => window.location.reload()}
              className="btn-primary"
            >
              もう一度確認する
            </button>
            <Link href="/support" className="btn-secondary">
              サポートを見る
            </Link>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-candy/20 bg-candy/10 px-4 py-3 text-base text-candy-dark">
          {error}
        </div>
      )}
    </div>
  );
}

function getStageTitle(generation: GenerationStatusPayload): string {
  if (generation.status === "completed") {
    return "絵本ができあがりました";
  }

  if (generation.status === "partial") {
    return "読める絵本ができました";
  }

  if (generation.phase === "failed") {
    return "絵本の生成に失敗しました";
  }

  if (generation.phase === "writing") {
    return "お話を組み立てています";
  }

  if (generation.phase === "finishing") {
    return "絵本を仕上げています";
  }

  return "ページに絵を描いています";
}

function getStageDescription(generation: GenerationStatusPayload): string {
  if (generation.status === "partial") {
    return "一部の画像は未生成ですが、生成済みページから絵本を表示します。";
  }

  if (generation.phase === "failed") {
    return "ページを移動せず、状況を確認できるようにしています。";
  }

  if (generation.phase === "writing") {
    return "インタビューの回答から本文とページ構成を作成しています。";
  }

  if (generation.phase === "finishing") {
    return "完成したページを確認して、絵本として読める状態にしています。";
  }

  return "1ページ目の画風を基準にして、残りのページを並行して描いています。";
}

function getEstimatedRemainingLabel(generation: GenerationStatusPayload): string {
  if (generation.phase === "done") {
    return "表示へ移動します";
  }

  if (generation.phase === "failed") {
    return "処理が停止しました";
  }

  if (generation.phase === "writing") {
    return "目安: あと2〜5分ほど";
  }

  if (generation.phase === "finishing") {
    return "目安: まもなく完了";
  }

  const remainingPages = Math.max(
    generation.totalPages - generation.completedPages - generation.failedPages,
    0
  );
  const lowerMinutes = Math.max(1, Math.ceil(remainingPages / 3));
  const upperMinutes = Math.max(lowerMinutes + 1, lowerMinutes + 2);

  return `目安: あと${lowerMinutes}〜${upperMinutes}分ほど`;
}
