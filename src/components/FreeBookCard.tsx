"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import TurnstileWidget from "@/components/TurnstileWidget";
import { readApiResponse } from "@/lib/clientApi";
import { getCheckoutRedirectTarget } from "@/lib/checkout";
import { TURNSTILE_FREE_BOOK_ACTION } from "@/lib/turnstile";

interface Props {
  interviewId: string;
  illustrationStyle: string;
  turnstileSiteKey: string | null;
  nonce?: string;
  dailyQuotaAvailable?: boolean;
  isShelfInterview?: boolean;
}

export default function FreeBookCard({
  interviewId,
  illustrationStyle,
  turnstileSiteKey,
  nonce,
  dailyQuotaAvailable = true,
  isShelfInterview = false,
}: Props) {
  const t = useTranslations("freeBook");
  const tCommon = useTranslations("common");
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Kept apart from `error`: a fresh token clears this one, but must not wipe
  // the answer to the last submit (the widget resets right after it).
  const [widgetFailed, setWidgetFailed] = useState(false);
  const shownError = error ?? (widgetFailed ? t("turnstileError") : null);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      submittingRef.current = false;
      setLoading(false);
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  const canSubmit =
    dailyQuotaAvailable &&
    Boolean(turnstileSiteKey) &&
    Boolean(turnstileToken) &&
    !loading;

  const handleStartFreeBook = async () => {
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/books/free", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          interviewId,
          illustrationStyle,
          turnstileToken,
        }),
      });
      const json = await readApiResponse(response);
      const bookId = (json.data as { bookId?: string } | undefined)?.bookId;
      if (json.success && bookId) {
        window.location.href = `/generate/${bookId}`;
        return;
      }

      const redirectTarget = getCheckoutRedirectTarget(json.data);
      if (redirectTarget) {
        window.location.href = redirectTarget;
        return;
      }

      setError(json.error || t("errors.startFailed"));
      submittingRef.current = false;
      setLoading(false);
    } catch {
      setError(tCommon("errors.networkRetry"));
      submittingRef.current = false;
      setLoading(false);
    } finally {
      setTurnstileResetKey((count) => count + 1);
      setTurnstileToken("");
    }
  };

  return (
    <div className="rounded-3xl border-2 border-rokusho/35 bg-paper-card p-6 shadow-book">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold tracking-[0.06em] text-rokusho">
          {t("kicker")}
        </p>
        <span className="rounded-full bg-rokusho/12 px-2.5 py-0.5 text-xs font-bold text-rokusho">
          {t("badge")}
        </span>
      </div>

      <h2 className="app-display mt-2 text-xl text-ink">{t("title")}</h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-2">
        {isShelfInterview ? t("descriptionShelf") : t("descriptionSolo")}
      </p>

      <ul className="mt-4 flex flex-col gap-1.5 text-xs text-ink-2">
        <li className="flex items-start gap-2">
          <span aria-hidden className="font-bold text-rokusho">
            ✓
          </span>
          <span>{t("highlights.pages")}</span>
        </li>
        <li className="flex items-start gap-2">
          <span aria-hidden className="font-bold text-rokusho">
            ✓
          </span>
          <span>{t("highlights.shelf")}</span>
        </li>
        <li className="flex items-start gap-2">
          <span aria-hidden className="font-bold text-rokusho">
            ✓
          </span>
          <span>{t("highlights.upgrade")}</span>
        </li>
      </ul>

      {!dailyQuotaAvailable ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-line bg-paper px-4 py-3 text-sm leading-relaxed text-ink-2"
        >
          {t("dailyLimitNotice")}
        </p>
      ) : !turnstileSiteKey ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-line bg-paper px-4 py-3 text-sm leading-relaxed text-ink-2"
        >
          {t("unavailableNotice")}
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          <TurnstileWidget
            siteKey={turnstileSiteKey}
            action={TURNSTILE_FREE_BOOK_ACTION}
            nonce={nonce}
            resetKey={turnstileResetKey}
            onTokenChange={(token) => {
              setTurnstileToken(token);
              if (token) setWidgetFailed(false);
            }}
            onError={() => setWidgetFailed(true)}
          />
          {!turnstileToken && !loading && (
            <p className="text-xs text-ink-3" role="status">
              {t("turnstilePrompt")}
            </p>
          )}
          <button
            type="button"
            onClick={handleStartFreeBook}
            disabled={!canSubmit}
            className="btn-primary self-start px-6 py-3 text-sm disabled:opacity-45 disabled:shadow-none"
          >
            {loading ? t("ctaLoading") : t("cta")}
          </button>
        </div>
      )}

      {shownError && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-[#c0392b]/20 bg-[#fff1ee] px-4 py-3 text-sm text-[#9d3328]"
        >
          {shownError}
        </p>
      )}
    </div>
  );
}
