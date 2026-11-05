"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { readApiResponse } from "@/lib/clientApi";

export default function BookRecoveryForm() {
  const t = useTranslations("recover.form");
  const tCommon = useTranslations("common");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/books/recover", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = await readApiResponse(res);

      if (!json.success) {
        setError(json.error || t("sendFailed"));
        return;
      }

      setSent(true);
    } catch {
      setError(tCommon("errors.network"));
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <div
        className="bg-cream rounded-2xl border border-washi-dark p-5"
        role="status"
        aria-live="polite"
      >
        <p className="text-sumi font-bold mb-2">{t("sentTitle")}</p>
        <p className="text-sm text-sumi-light">{t("sentBody")}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-busy={loading}
      className="bg-cream rounded-2xl border border-washi-dark p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="recovery-email" className="text-sm font-bold text-sumi">
          {t("emailLabel")}
        </label>
        <input
          id="recovery-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("emailPlaceholder")}
          autoComplete="email"
          inputMode="email"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "recovery-email-help recovery-email-error" : "recovery-email-help"}
          className="px-4 py-3 bg-washi rounded-xl text-sm text-sumi border border-washi-dark focus:outline-hidden focus:border-accent focus:ring-[3px] focus:ring-accent-soft"
        />
        <p id="recovery-email-help" className="text-xs text-sumi-light">
          {t("emailHelp")}
        </p>
      </div>

      {error && (
        <p id="recovery-email-error" className="text-shu text-sm" role="alert" aria-live="assertive">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading || !email.trim()}
        className="btn-primary disabled:opacity-50 self-start"
      >
        {loading ? t("sending") : t("submit")}
      </button>
    </form>
  );
}
