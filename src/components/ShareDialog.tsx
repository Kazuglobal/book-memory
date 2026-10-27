"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { readApiResponse } from "@/lib/clientApi";

interface Props {
  bookId: string;
  existingUuid: string | null;
  existingIsPublic?: boolean;
}

export default function ShareDialog({
  bookId,
  existingUuid,
  existingIsPublic = true,
}: Props) {
  const t = useTranslations("shareDialog");
  const tCommon = useTranslations("common");
  const [uuid, setUuid] = useState<string | null>(existingUuid);
  const [isPublic, setIsPublic] = useState(existingIsPublic);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shareUrl =
    uuid && isPublic
      ? `${typeof window !== "undefined" ? window.location.origin : ""}/share/${uuid}`
      : null;

  const createShareLink = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/books/${bookId}/share`, {
        method: "POST",
      });
      const json = await readApiResponse(res);
      if (!json.success) {
        setError(json.error || t("errors.createFailed"));
        setLoading(false);
        return;
      }
      setUuid(json.data.uuid);
      setIsPublic(true);
    } catch {
      setError(tCommon("errors.network"));
    } finally {
      setLoading(false);
    }
  };

  const updateVisibility = async (nextIsPublic: boolean) => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/books/${bookId}/share`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: nextIsPublic }),
      });
      const json = await readApiResponse(res);
      if (!json.success) {
        setError(json.error || t("errors.updateFailed"));
        setLoading(false);
        return;
      }
      setIsPublic(nextIsPublic);
    } catch {
      setError(tCommon("errors.network"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-cream rounded-2xl border border-washi-dark p-5">
      <h3 className="text-lg font-bold text-sumi mb-3">{t("title")}</h3>

      {uuid && isPublic && shareUrl && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-sumi-light">{t("publicDescription")}</p>
          <div className="flex gap-2">
            <input
              value={shareUrl}
              readOnly
              className="flex-1 px-4 py-3 bg-washi rounded-xl text-sm text-sumi border border-washi-dark"
            />
            <button onClick={copyUrlFactory(shareUrl, setCopied)} className="btn-secondary text-sm">
              {copied ? t("copied") : t("copy")}
            </button>
          </div>
          <button
            onClick={() => updateVisibility(false)}
            disabled={loading}
            className="self-start text-sm text-sumi-light underline disabled:opacity-50"
          >
            {t("makePrivate")}
          </button>
        </div>
      )}

      {uuid && !isPublic && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-sumi-light">{t("privateDescription")}</p>
          <button
            onClick={() => updateVisibility(true)}
            disabled={loading}
            className="btn-secondary text-sm self-start disabled:opacity-50"
          >
            {t("makePublic")}
          </button>
        </div>
      )}

      {!uuid && (
        <button
          onClick={createShareLink}
          disabled={loading}
          className="btn-primary disabled:opacity-50"
        >
          {loading ? t("creating") : t("create")}
        </button>
      )}

      {error && (
        <p className="text-shu text-sm mt-2">{error}</p>
      )}
    </div>
  );
}

function copyUrlFactory(
  shareUrl: string,
  setCopied: (value: boolean) => void
) {
  return async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const input = document.createElement("input");
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };
}
