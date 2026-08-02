"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  getCheckoutSuccessPageStatus,
  type CheckoutSuccessPageStatus,
} from "@/lib/checkout";
import { safeSetLocalStorage } from "@/lib/browserStorage";
import GenerationBookStage from "@/components/GenerationBookStage";

type PageStatus = "checking" | "done" | CheckoutSuccessPageStatus;

const richTags = {
  br: () => <br />,
};

function CheckoutSuccessContent() {
  const t = useTranslations("checkout.success");
  const searchParams = useSearchParams();
  const router = useRouter();
  const sessionId = searchParams.get("session_id");
  const isRegenerate = searchParams.get("regen") === "true";
  const [status, setStatus] = useState<PageStatus>("checking");
  const [pollAttempt, setPollAttempt] = useState(0);
  const processingMessage = t(
    isRegenerate ? "processing.messageRegenerate" : "processing.message"
  );

  useEffect(() => {
    if (!sessionId) {
      setStatus("error");
      return;
    }

    let attempts = 0;
    const maxAttempts = 30;

    const poll = async () => {
      try {
        const res = await fetch(`/api/checkout/verify?session_id=${sessionId}`);
        const json = await res.json();

        if (json.success && json.data.status === "paid" && json.data.bookId) {
          safeSetLocalStorage(
            `ehon_book_${json.data.bookId}`,
            JSON.stringify({ bookId: json.data.bookId, ts: Date.now() })
          );
          setStatus("done");
          router.push(`/generate/${json.data.bookId}`);
          return;
        }

        if (json.success) {
          const nextStatus = getCheckoutSuccessPageStatus(json.data.status);

          if (nextStatus === "processing") {
            setStatus("processing");
            attempts++;
            setPollAttempt(attempts);
            if (attempts < maxAttempts) {
              setTimeout(poll, 2000);
            } else {
              setStatus("error");
            }
            return;
          }

          setStatus(nextStatus);
          return;
        }

        setStatus("error");
      } catch {
        attempts++;
        setPollAttempt(attempts);
        if (attempts < maxAttempts) {
          setTimeout(poll, 2000);
        } else {
          setStatus("error");
        }
      }
    };

    poll();
  }, [sessionId, router]);

  const waitingProgress =
    status === "checking" ? 8 : Math.min(65, 18 + pollAttempt * 4);

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-5 py-10">
      {status === "checking" || status === "processing" ? (
        <GenerationBookStage
          phase="writing"
          progressPercent={waitingProgress}
          title={
            status === "checking" ? t("checking.title") : t("processing.title")
          }
          description={
            status === "checking" ? t("checking.description") : processingMessage
          }
          estimatedRemainingLabel={
            status === "checking"
              ? t("checking.estimatedRemaining")
              : t("processing.estimatedRemaining")
          }
        />
      ) : status === "done" ? (
        <GenerationBookStage
          phase="done"
          progressPercent={100}
          title={t("done.title")}
          description={t("done.description")}
          estimatedRemainingLabel={t("done.estimatedRemaining")}
        />
      ) : status === "refunded" ? (
        <>
          <div className="text-5xl">💸</div>
          <p className="text-lg font-bold text-center" style={{ color: "var(--color-candy, #f87171)" }}>
            {t.rich("refunded.title", richTags)}
          </p>
          <p className="text-sm text-center opacity-70">
            {t.rich("refunded.description", richTags)}
          </p>
          <button
            onClick={() => router.push("/")}
            className="btn-primary"
          >
            {t("refunded.backToTop")}
          </button>
        </>
      ) : status === "generation_failed" ? (
        <>
          <div className="text-5xl">⚠️</div>
          <p className="text-lg font-bold text-center" style={{ color: "var(--color-candy, #f87171)" }}>
            {t.rich("generationFailed.title", richTags)}
          </p>
          <p className="text-sm text-center opacity-70">
            {t.rich("generationFailed.description", richTags)}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="btn-primary"
          >
            {t("generationFailed.retry")}
          </button>
        </>
      ) : status === "integrity_error" ? (
        <>
          <p className="text-lg font-bold text-center" style={{ color: "var(--color-candy, #f87171)" }}>
            {t.rich("integrityError.title", richTags)}
          </p>
          <p className="text-sm text-center opacity-70">
            {t.rich("integrityError.description", richTags)}
          </p>
          <button
            onClick={() => router.push("/")}
            className="btn-primary"
          >
            {t("integrityError.backToTop")}
          </button>
        </>
      ) : (
        <>
          <div className="text-5xl">⏳</div>
          <p className="text-lg font-bold text-center" style={{ color: "var(--color-candy, #f87171)" }}>
            {t.rich("error.title", richTags)}
          </p>
          <p className="text-sm text-center opacity-70">
            {t.rich("error.description", richTags)}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="btn-primary"
          >
            {t("error.reload")}
          </button>
        </>
      )}
    </div>
  );
}

function CheckoutSuccessFallback() {
  const t = useTranslations("checkout.success");

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 py-10">
      <GenerationBookStage
        phase="writing"
        progressPercent={8}
        title={t("fallback.title")}
        description={t("fallback.description")}
        estimatedRemainingLabel={t("fallback.estimatedRemaining")}
      />
    </div>
  );
}

export default function CheckoutSuccessClient() {
  return (
    <Suspense fallback={<CheckoutSuccessFallback />}>
      <CheckoutSuccessContent />
    </Suspense>
  );
}
