"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { trackShelfEngagement } from "@/components/ShelfJoinCta";
import { getStoredDisplayName, storeDisplayName } from "@/lib/displayName";
import { localizedPathname } from "@/lib/localeResolution";
import TermsAgeConsent from "@/components/TermsAgeConsent";

const STEP_KEYS = [
  "steps.name",
  "steps.interview",
  "steps.style",
  "steps.plan",
] as const;

export default function ShelfJoinForm({
  shelfName,
  joinToken,
}: {
  shelfName: string;
  joinToken: string;
}) {
  const router = useRouter();
  const t = useTranslations("shelfJoin.form");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [authorName, setAuthorName] = useState("");
  const [consented, setConsented] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const storedName = getStoredDisplayName();
    if (storedName) {
      setAuthorName((current) => current || storedName);
    }
  }, []);

  const handleStart = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!consented || !termsAccepted) return;
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/interviews", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shelfToken: joinToken,
          authorName,
        }),
      });
      const json = await response.json();

      if (!json.success) {
        setError(json.error || t("errors.joinFailed"));
        return;
      }

      storeDisplayName(authorName);

      const source = new URLSearchParams(window.location.search).get("from");
      trackShelfEngagement({
        eventType: "interview_started",
        joinToken,
        location: "join_form",
        source,
      });

      router.push(`/interview/${json.data.interviewId}`);
    } catch {
      setError(tCommon("errors.network"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleStart}
      className="bg-paper-card rounded-3xl border border-line shadow-book p-6 sm:p-8 flex flex-col gap-5"
    >
      <div className="space-y-1">
        <p className="text-xs font-bold text-ink-3">{t("shelfLabel")}</p>
        <h2 className="app-display text-2xl text-ink">{shelfName}</h2>
        <p className="text-sm text-ink-2 pt-1">{t("intro")}</p>
        <p className="text-xs text-ink-3">{t("browserNote")}</p>
      </div>

      <ol
        className="flex flex-col gap-2 rounded-xl bg-paper-deep px-4 py-3 sm:flex-row sm:items-center sm:gap-1.5"
        aria-label={t("stepsLabel")}
      >
        {STEP_KEYS.map((stepKey, index) => (
          <li
            key={stepKey}
            className="flex items-center gap-2 text-xs text-ink"
          >
            <span
              aria-hidden="true"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-white"
            >
              {index + 1}
            </span>
            <span className="font-bold">{t(stepKey)}</span>
            {index < STEP_KEYS.length - 1 && (
              <span
                aria-hidden="true"
                className="hidden text-ink-3/50 sm:inline"
              >
                →
              </span>
            )}
          </li>
        ))}
      </ol>

      <p className="-mt-2 text-xs text-ink-2 leading-relaxed">
        {t("paymentNote")}
      </p>

      <div className="space-y-2">
        <label htmlFor="author-name" className="text-sm font-bold text-ink">
          {t("nameLabel")}
        </label>
        <input
          id="author-name"
          value={authorName}
          onChange={(event) => setAuthorName(event.target.value)}
          placeholder={t("namePlaceholder")}
          className="w-full sm:max-w-sm px-4 py-3 rounded-xl border border-ink/15 bg-white focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-soft transition-shadow"
        />
      </div>

      <div className="bg-paper-deep rounded-xl border border-line px-4 py-3 space-y-2">
        <p className="text-xs text-ink-2 leading-relaxed">
          {t("publishNotice")}
        </p>
        <p className="text-xs text-ink-2 leading-relaxed">
          {t.rich("privacyNotice", {
            privacyLink: (chunks) => (
              <a
                href={localizedPathname("/legal/privacy", locale)}
                className="underline"
                target="_blank"
                rel="noreferrer"
              >
                {chunks}
              </a>
            ),
          })}
        </p>
        <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={consented}
            onChange={(event) => setConsented(event.target.checked)}
            className="mt-1 accent-[#c0704f]"
          />
          <span>{t("consentLabel")}</span>
        </label>
        <TermsAgeConsent
          id="join-terms-consent"
          checked={termsAccepted}
          onChange={setTermsAccepted}
        />
      </div>

      {error && (
        <div className="bg-[#fff1ee] text-[#9d3328] px-4 py-3 rounded-xl text-sm border border-[#c0392b]/20">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || !authorName.trim() || !consented || !termsAccepted}
        className="btn-primary disabled:opacity-50 self-start"
      >
        {loading ? t("submitLoading") : t("submit")}
      </button>
    </form>
  );
}
