"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  getCheckoutSuccessPageStatus,
  type CheckoutSuccessPageStatus,
} from "@/lib/checkout";
import { safeSetLocalStorage } from "@/lib/browserStorage";
import { localizedPathname } from "@/lib/localeResolution";
import type { SupportedLocale } from "@/lib/i18n";
import GenerationBookStage from "@/components/GenerationBookStage";

// "missing": opened without a Stripe session (bookmark, shared link, lost
// query). Nothing is known about a payment then, so nothing may be claimed.
// "paid_unclaimed": paid, but this browser holds nothing that proves it is the
// buyer (another browser or device, cleared cookies), so the server withholds
// the book. Waiting cannot change that; the recovery email can.
type PageStatus =
  | "checking"
  | "done"
  | "missing"
  | "unverified"
  | "paid_unclaimed"
  | CheckoutSuccessPageStatus;

const POLL_INTERVAL_MS = 2000;
const MAX_POLL_ATTEMPTS = 30;
// Bound how long the success screen waits for the auxiliary claim-ack POST so
// a slow/stalled response never traps the buyer before navigating to /generate
// (where /api/books/[bookId]/status also clears any remaining claim verifier).
const CLAIM_ACK_TIMEOUT_MS = 1500;

const richTags = {
  br: () => <br />,
};

function Outcome({
  icon,
  title,
  description,
  children,
}: {
  icon?: string;
  title: ReactNode;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {icon && (
        <div className="text-5xl" aria-hidden="true">
          {icon}
        </div>
      )}
      <h1 className="text-lg font-bold text-center text-candy-dark">{title}</h1>
      <p className="text-sm text-center text-ink-2 leading-relaxed">{description}</p>
      <div className="flex flex-wrap items-center justify-center gap-3">{children}</div>
    </>
  );
}

function CheckoutSuccessContent() {
  const t = useTranslations("checkout.success");
  const locale = useLocale() as SupportedLocale;
  const searchParams = useSearchParams();
  const router = useRouter();
  const sessionId = searchParams.get("session_id");
  const isRegenerate = searchParams.get("regen") === "true";
  const [status, setStatus] = useState<PageStatus>(sessionId ? "checking" : "missing");
  const [pollAttempt, setPollAttempt] = useState(0);
  const processingMessage = t(
    isRegenerate ? "processing.messageRegenerate" : "processing.message"
  );

  useEffect(() => {
    if (!sessionId) {
      setStatus("missing");
      return;
    }

    // Leaving the page must stop the loop: a late "paid" answer would
    // otherwise navigate the reader away from wherever they went next.
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ackTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    let paymentConfirmed = false;

    const retryLater = (delayMs = POLL_INTERVAL_MS) => {
      attempts++;
      setPollAttempt(attempts);
      if (attempts < MAX_POLL_ATTEMPTS) {
        timer = setTimeout(poll, delayMs);
      } else {
        setStatus(paymentConfirmed ? "error" : "unverified");
      }
    };

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/checkout/verify?session_id=${encodeURIComponent(sessionId)}`
        );
        if (cancelled) return;

        if (res.status === 429) {
          const retryAfter = Number(res.headers.get("Retry-After"));
          retryLater(Math.max(POLL_INTERVAL_MS, (retryAfter || 0) * 1000));
          return;
        }
        if (res.status >= 500) {
          retryLater();
          return;
        }
        if (res.status === 404) {
          setStatus("missing");
          return;
        }

        const json = await res.json();
        if (cancelled) return;

        if (json.success && json.data.status === "paid" && json.data.bookId) {
          safeSetLocalStorage(
            `ehon_book_${json.data.bookId}`,
            JSON.stringify({ bookId: json.data.bookId, ts: Date.now() })
          );
          // Prove the browser received ehon_owner_<bookId> so the server
          // immediately invalidates the fallback checkout claim verifier.
          // Cap the wait so a stalled response never blocks navigation; keepalive
          // lets the POST finish in the background and /generate status polling
          // also clears the verifier if the ack arrived late or failed.
          try {
            const ackPromise = fetch(
              `/api/checkout/verify?session_id=${encodeURIComponent(sessionId)}`,
              { method: "POST", credentials: "same-origin", keepalive: true }
            ).catch(() => undefined);
            const timeoutPromise = new Promise<void>((resolve) => {
              ackTimer = setTimeout(resolve, CLAIM_ACK_TIMEOUT_MS);
            });
            await Promise.race([ackPromise, timeoutPromise]);
          } finally {
            if (ackTimer !== null) {
              clearTimeout(ackTimer);
              ackTimer = null;
            }
          }
          if (cancelled) return;
          setStatus("done");
          router.push(`/generate/${json.data.bookId}`);
          return;
        }

        if (json.success && json.data.status === "paid") {
          setStatus("paid_unclaimed");
          return;
        }

        if (json.success) {
          const nextStatus = getCheckoutSuccessPageStatus(json.data.status);
          if (nextStatus === "processing") {
            // "pending" can still mean Stripe has not confirmed payment.
            paymentConfirmed ||= json.data.status === "processing";
            setStatus(paymentConfirmed ? "processing" : "checking");
            retryLater();
            return;
          }
          setStatus(nextStatus === "error" && !paymentConfirmed ? "unverified" : nextStatus);
          return;
        }

        setStatus(paymentConfirmed ? "error" : "unverified");
      } catch {
        if (!cancelled) retryLater();
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (ackTimer) clearTimeout(ackTimer);
    };
  }, [sessionId, router]);

  const waitingProgress =
    status === "checking" ? 8 : Math.min(65, 18 + pollAttempt * 4);

  const libraryLink = (
    <Link href="/library" className="btn-secondary">
      {t("links.library")}
    </Link>
  );
  const supportLink = (
    <Link
      href={localizedPathname("/support", locale)}
      className="inline-flex min-h-11 items-center underline text-sm text-ink-2"
    >
      {t("links.support")}
    </Link>
  );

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
      ) : status === "missing" ? (
        <Outcome title={t("missing.title")} description={t("missing.description")}>
          <Link href="/library" className="btn-primary">
            {t("links.library")}
          </Link>
          <Link
            href="/recover"
            className="inline-flex min-h-11 items-center underline text-sm text-ink-2"
          >
            {t("links.recover")}
          </Link>
        </Outcome>
      ) : status === "paid_unclaimed" ? (
        <Outcome
          title={t.rich("paidUnclaimed.title", richTags)}
          description={t.rich("paidUnclaimed.description", richTags)}
        >
          <Link href="/recover" className="btn-primary">
            {t("links.recover")}
          </Link>
          {libraryLink}
          {supportLink}
        </Outcome>
      ) : status === "refunded" ? (
        <Outcome
          icon="💸"
          title={t.rich("refunded.title", richTags)}
          description={t.rich("refunded.description", richTags)}
        >
          <button onClick={() => router.push(localizedPathname("/", locale))} className="btn-primary">
            {t("refunded.backToTop")}
          </button>
          {libraryLink}
        </Outcome>
      ) : status === "generation_failed" ? (
        <Outcome
          icon="⚠️"
          title={t.rich("generationFailed.title", richTags)}
          description={t.rich("generationFailed.description", richTags)}
        >
          <button onClick={() => window.location.reload()} className="btn-primary">
            {t("generationFailed.retry")}
          </button>
          {libraryLink}
          {supportLink}
        </Outcome>
      ) : status === "integrity_error" ? (
        <Outcome
          title={t.rich("integrityError.title", richTags)}
          description={t.rich("integrityError.description", richTags)}
        >
          <button onClick={() => router.push(localizedPathname("/", locale))} className="btn-primary">
            {t("integrityError.backToTop")}
          </button>
          {libraryLink}
          {supportLink}
        </Outcome>
      ) : (
        <Outcome
          icon="⏳"
          title={t.rich(status === "unverified" ? "unverified.title" : "error.title", richTags)}
          description={t.rich(status === "unverified" ? "unverified.description" : "error.description", richTags)}
        >
          <button onClick={() => window.location.reload()} className="btn-primary">
            {t("error.reload")}
          </button>
          {libraryLink}
          {supportLink}
        </Outcome>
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
