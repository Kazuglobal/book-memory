"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { trackShelfEngagement } from "@/components/ShelfJoinCta";
import { getStoredDisplayName, storeDisplayName } from "@/lib/displayName";
import { localizedPathname } from "@/lib/localeResolution";
import TermsAgeConsent from "@/components/TermsAgeConsent";
import { readApiResponse } from "@/lib/clientApi";

const STEP_KEYS = [
  "steps.name",
  "steps.interview",
  "steps.style",
  "steps.plan",
] as const;

export default function ShelfJoinForm({
  shelfName,
  joinToken,
  groups = [],
  initialGroup = null,
}: {
  shelfName: string;
  joinToken: string;
  groups?: string[];
  initialGroup?: string | null;
}) {
  const router = useRouter();
  const t = useTranslations("shelfJoin.form");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const format = useFormatter();
  const [authorName, setAuthorName] = useState("");
  const [groupName, setGroupName] = useState(
    initialGroup && groups.includes(initialGroup) ? initialGroup : ""
  );
  const [consented, setConsented] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  // Set synchronously: each join creates an interview (and a Gemini call), so
  // a second press before React re-renders must not send another request.
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const storedName = getStoredDisplayName();
    if (storedName) {
      setAuthorName((current) => current || storedName);
    }
  }, []);

  const hasGroups = groups.length > 0;

  const handleStart = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!consented || !termsAccepted || (hasGroups && !groupName) || submittingRef.current) return;
    submittingRef.current = true;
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
          ...(hasGroups ? { groupName } : {}),
        }),
      });
      const json = await readApiResponse(response);

      if (!json.success) {
        setError(json.error || t("errors.joinFailed"));
        submittingRef.current = false;
        setLoading(false);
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

      // Stay disabled while the interview page loads (UX-04).
      router.push(`/interview/${json.data.interviewId}`);
    } catch {
      setError(tCommon("errors.network"));
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const missing = [
    !authorName.trim() && t("missing.name"),
    hasGroups && !groupName && t("missing.group"),
    !consented && t("missing.consent"),
    !termsAccepted && t("missing.terms"),
  ].filter((item): item is string => Boolean(item));

  return (
    <form
      onSubmit={handleStart}
      className="bg-paper-card rounded-3xl border border-line shadow-book p-6 sm:p-8 flex flex-col gap-5"
    >
      <div className="space-y-1">
        <p className="text-xs font-bold text-ink-3">{t("shelfLabel")}</p>
        <h2 className="app-display text-2xl text-ink">{shelfName}</h2>
        <p className="text-sm text-ink-2 pt-1">{t("intro")}</p>
        <p className="text-xs text-ink-2 leading-relaxed">{t("browserNote")}</p>
        <a
          href={localizedPathname("/recover", locale)}
          className="inline-flex min-h-11 items-center text-xs font-bold text-ink-2 underline underline-offset-2"
        >
          {t("recoverLink")}
        </a>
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
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-white"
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
          className="w-full sm:max-w-sm px-4 py-3 rounded-xl border border-ink/15 bg-white focus:outline-hidden focus:border-accent focus:ring-[3px] focus:ring-accent-soft transition-shadow"
        />
      </div>

      {hasGroups && (
        <fieldset className="space-y-2.5">
          <legend className="text-sm font-bold text-ink">{t("groupLabel")}</legend>
          <p className="text-xs text-ink-2 leading-relaxed">{t("groupHint")}</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("groupLabel")}>
            {groups.map((option) => {
              const selected = groupName === option;
              return (
                <label
                  key={option}
                  className={[
                    "inline-flex min-h-11 cursor-pointer items-center rounded-xl border px-4 py-2 text-sm font-bold transition-colors",
                    selected
                      ? "border-[#1f3fb0] bg-[#1f3fb0] text-white"
                      : "border-ink/15 bg-white text-ink hover:border-[#1f3fb0]/60",
                  ].join(" ")}
                >
                  <input
                    type="radio"
                    name="shelf-group"
                    value={option}
                    checked={selected}
                    onChange={() => setGroupName(option)}
                    className="sr-only"
                  />
                  <span>{option}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <fieldset className="bg-paper-deep rounded-xl border border-line px-4 py-4 space-y-3">
        <legend className="sr-only">{t("consentDetails")}</legend>
        <p className="text-sm text-ink-2 leading-relaxed">{t("consentSummary")}</p>
        <details className="text-xs text-ink-2 leading-relaxed">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-bold underline underline-offset-2">{t("consentDetails")}</summary>
          <div className="space-y-2 pt-2">
            <p>{t("publishNotice")}</p>
            <p>{t.rich("privacyNotice", {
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
            })}</p>
          </div>
        </details>
        <div className="border-t border-line pt-3 space-y-3">
          <label className="flex min-h-11 items-start gap-2 text-sm text-ink cursor-pointer">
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
      </fieldset>

      {error && (
        <div role="alert" className="bg-[#fff1ee] text-[#9d3328] px-4 py-3 rounded-xl text-sm border border-[#c0392b]/20">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || missing.length > 0}
        aria-describedby={missing.length > 0 ? "join-missing-hint" : undefined}
        className="btn-primary disabled:opacity-50 self-start"
      >
        {loading ? t("submitLoading") : t("submit")}
      </button>
      {missing.length > 0 && (
        <p id="join-missing-hint" className="-mt-3 text-sm text-ink-2" role="status">
          {t("missingHint", { items: format.list(missing, { type: "conjunction" }) })}
        </p>
      )}
    </form>
  );
}
