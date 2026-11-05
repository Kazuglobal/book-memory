"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { readApiResponse } from "@/lib/clientApi";

type Props = {
  interviewId: string;
  illustrationStyle: string;
  initiallyGenerated: boolean;
};

// 施策3: 決済前に表紙1枚を無料生成して見せる。
// 生成はインタビュー1件につき1回のみ（API側でガード）。
export default function CoverPreviewCard({
  interviewId,
  illustrationStyle,
  initiallyGenerated,
}: Props) {
  const t = useTranslations("coverPreview");
  const tCommon = useTranslations("common");
  const [generated, setGenerated] = useState(initiallyGenerated);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(0);

  const handleGenerate = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/interviews/${interviewId}/preview`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style: illustrationStyle }),
      });
      const json = await readApiResponse(res);

      if (!json.success) {
        setError(json.error || t("errors.generateFailed"));
        return;
      }

      setImageVersion((version) => version + 1);
      setGenerated(true);
    } catch {
      setError(tCommon("errors.networkRetry"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-3xl border border-line bg-paper-card p-6 shadow-book">
      <p className="text-xs font-bold text-ink-3">{t("kicker")}</p>
      <h2 className="app-display mt-1 text-xl text-ink">{t("title")}</h2>

      {generated ? (
        <div className="mt-4 flex flex-col items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/interviews/${interviewId}/preview/image?v=${imageVersion}`}
            alt={t("coverAlt")}
            className="w-full max-w-sm rounded-2xl border border-line shadow-book"
          />
          <p className="text-xs text-ink-3">{t("generatedNote")}</p>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm leading-relaxed text-ink-2">{t("pitch")}</p>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="btn-secondary self-start px-5 py-2.5 text-sm disabled:opacity-50"
          >
            {loading ? t("generateButtonLoading") : t("generateButton")}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-[#c0392b]/20 bg-[#fff1ee] px-4 py-3 text-sm text-[#9d3328]">
          {error}
        </p>
      )}
    </div>
  );
}
