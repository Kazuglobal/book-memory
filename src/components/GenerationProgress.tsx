"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import GenerationBookStage from "@/components/GenerationBookStage";
import { localizedPathname } from "@/lib/localeResolution";
import type { SupportedLocale } from "@/lib/i18n";
import type { GenerationStatusPayload } from "@/lib/generationStatus";
import { readApiResponse } from "@/lib/clientApi";

interface Props {
  bookId: string;
  /** Where "make it again" leads when generation fails (UX-02). */
  retryHref: string;
  /** What the server already knows, so a failed book never flashes "writing". */
  initialStatus?: "generating" | "failed";
  isFreeBook?: boolean;
}

type GenerationTranslator = ReturnType<typeof useTranslations<"generation">>;

/** The status API's answers that mean the book is gone or not this browser's. */
const PERMANENT_STATUS_CODES = new Set([401, 403, 404, 410]);
const POLL_INTERVAL_MS = 2500;

function initialGenerationStatus(
  initialStatus: "generating" | "failed"
): GenerationStatusPayload {
  return {
    status: initialStatus,
    phase: initialStatus === "failed" ? "failed" : "writing",
    totalPages: 0,
    completedPages: 0,
    failedPages: 0,
    activePages: 0,
    progressPercent: 0,
    startedAt: "",
    pages: [],
  };
}

export default function GenerationProgress({
  bookId,
  retryHref,
  initialStatus = "generating",
  isFreeBook = false,
}: Props) {
  const t = useTranslations("generation");
  const tCommon = useTranslations("common");
  const locale = useLocale() as SupportedLocale;
  const router = useRouter();
  const [generation, setGeneration] = useState<GenerationStatusPayload>(() =>
    initialGenerationStatus(initialStatus)
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let stopped = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let redirectId: ReturnType<typeof setTimeout> | null = null;

    const stopPolling = () => {
      stopped = true;
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const poll = async () => {
      let nextDelay = POLL_INTERVAL_MS;
      try {
        const res = await fetch(`/api/books/${bookId}/status`, {
          cache: "no-store",
        });
        const json = await readApiResponse(res);
        if (cancelled) {
          return;
        }

        if (!json.success) {
          setError(json.error ?? t("errors.statusCheck"));
          if (res.status === 429 || res.status === 503) {
            const seconds = Number(res.headers.get("Retry-After"));
            nextDelay = Number.isFinite(seconds) && seconds > 0
              ? Math.max(POLL_INTERVAL_MS, Math.min(3600, seconds) * 1000)
              : 10_000;
          }
          // Our API saying the book is missing or not this browser's will not
          // fix itself; asking every 2.5s forever only burns requests. A rate
          // limit or an edge's HTML error page (no `error` from us) can pass.
          if (PERMANENT_STATUS_CODES.has(res.status) && typeof json.error === "string") {
            stopPolling();
          }
          return;
        }

        const nextGeneration = json.data as GenerationStatusPayload;
        setGeneration(nextGeneration);
        setError(null);

        if (nextGeneration.status === "completed") {
          stopPolling();
          redirectId = setTimeout(() => {
            if (!cancelled) {
              router.push(`/book/${bookId}`);
            }
          }, 1500);
        } else if (nextGeneration.status === "partial") {
          // 全額返金の説明を読み切れないうちに画面が切り替わらないよう、
          // 自動では遷移せず、ボタンで絵本を開いてもらう。
          stopPolling();
        } else if (nextGeneration.status === "failed") {
          stopPolling();
        }
      } catch {
        if (!cancelled) {
          setError(tCommon("errors.network"));
        }
      } finally {
        if (!cancelled && !stopped) {
          pollTimer = setTimeout(poll, nextDelay);
        }
      }
    };

    void poll();

    return () => {
      cancelled = true;
      stopPolling();
      if (redirectId) {
        clearTimeout(redirectId);
      }
    };
  }, [bookId, router, t, tCommon]);

  const estimatedRemainingLabel = useMemo(
    () => getEstimatedRemainingLabel(t, generation),
    [generation, t]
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
        title={getStageTitle(t, generation)}
        description={getStageDescription(t, generation, isFreeBook)}
        estimatedRemainingLabel={estimatedRemainingLabel}
        waiting={generation.status === "generating" && generation.phase !== "failed"}
      />

      {generation.status === "generating" && generation.phase !== "failed" && (
        <p className="w-full max-w-md text-center text-sm text-ink-3 leading-relaxed">
          {t.rich(isFreeBook ? "keepOpenNoticeFree" : "keepOpenNotice", {
            library: (chunks) => (
              <Link href="/library" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}

      {generation.status === "partial" && (
        <div className="w-full max-w-md rounded-lg border border-line bg-paper-card px-5 py-4 text-center">
          {/* 舞台（GenerationBookStage）は完了後に説明文を出さないので、
              全額返金のお知らせはここで出す。 */}
          <p className="text-base leading-relaxed text-ink-2">
            {t(isFreeBook ? "stageDescription.partialFree" : "stageDescription.partial")}
          </p>
          <button
            type="button"
            onClick={() => router.push(`/book/${bookId}`)}
            className="btn-primary mt-4"
          >
            {t("openBook")}
          </button>
        </div>
      )}

      {generation.phase === "failed" && (
        <div className="w-full max-w-md rounded-lg border border-candy/20 bg-candy/10 px-5 py-4 text-center">
          <p className="text-base font-bold text-candy-dark">
            {t(isFreeBook ? "failedNoticeFree" : "failedNotice")}
          </p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
            <Link href={retryHref} className="btn-primary">
              {t("retry")}
            </Link>
            <Link href="/library" className="btn-secondary">
              {t("goLibrary")}
            </Link>
            <Link href={localizedPathname("/support", locale)} className="btn-secondary">
              {t("viewSupport")}
            </Link>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-candy/20 bg-candy/10 px-4 py-3 text-base text-candy-dark">
          {error}
        </div>
      )}
    </div>
  );
}

function getStageTitle(
  t: GenerationTranslator,
  generation: GenerationStatusPayload
): string {
  if (generation.status === "completed") {
    return t("stageTitle.completed");
  }

  if (generation.status === "partial") {
    return t("stageTitle.partial");
  }

  if (generation.phase === "failed") {
    return t("stageTitle.failed");
  }

  if (generation.phase === "writing") {
    return t("stageTitle.writing");
  }

  if (generation.phase === "finishing") {
    return t("stageTitle.finishing");
  }

  return t("stageTitle.illustrating");
}

function getStageDescription(
  t: GenerationTranslator,
  generation: GenerationStatusPayload,
  isFreeBook: boolean
): string {
  if (generation.status === "partial") {
    return t(isFreeBook ? "stageDescription.partialFree" : "stageDescription.partial");
  }

  if (generation.phase === "failed") {
    return t(isFreeBook ? "stageDescription.failedFree" : "stageDescription.failed");
  }

  if (generation.phase === "writing") {
    return t("stageDescription.writing");
  }

  if (generation.phase === "finishing") {
    return t("stageDescription.finishing");
  }

  return t("stageDescription.illustrating");
}

function getEstimatedRemainingLabel(
  t: GenerationTranslator,
  generation: GenerationStatusPayload
): string {
  if (generation.phase === "done") {
    return t("estimate.done");
  }

  if (generation.phase === "failed") {
    return t("estimate.failed");
  }

  if (generation.phase === "writing") {
    return t("estimate.writing");
  }

  if (generation.phase === "finishing") {
    return t("estimate.finishing");
  }

  const remainingPages = Math.max(
    generation.totalPages - generation.completedPages - generation.failedPages,
    0
  );
  const lowerMinutes = Math.max(1, Math.ceil(remainingPages / 3));
  const upperMinutes = Math.max(lowerMinutes + 1, lowerMinutes + 2);

  return t("estimate.remainingRange", {
    lower: lowerMinutes,
    upper: upperMinutes,
  });
}
