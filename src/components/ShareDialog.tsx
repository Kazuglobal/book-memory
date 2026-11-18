"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { copyTextToClipboard } from "@/lib/clipboard";
import { readApiResponse } from "@/lib/clientApi";

interface Props {
  bookId: string;
  existingUuid: string | null;
  existingIsPublic?: boolean;
  /** 共有リンクを作った・公開／非公開を切り替えたあと（同じ画面の表示を追いつかせる）。 */
  onChange?: (link: { uuid: string; isPublic: boolean }) => void;
}

export default function ShareDialog({
  bookId,
  existingUuid,
  existingIsPublic = true,
  onChange,
}: Props) {
  const t = useTranslations("shareDialog");
  const tCommon = useTranslations("common");
  const [uuid, setUuid] = useState<string | null>(existingUuid);
  const [isPublic, setIsPublic] = useState(existingIsPublic);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Read after mount: using window.location during render made the server
  // HTML ("/share/…") and the first client render ("https://…") disagree,
  // a hydration mismatch (UX-11).
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const shareUrl = uuid && isPublic ? `${origin}/share/${uuid}` : null;

  const copyShareUrl = async (url: string) => {
    setError(null);
    if (await copyTextToClipboard(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setError(t("errors.copyFailed"));
    }
  };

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
      onChange?.({ uuid: json.data.uuid, isPublic: true });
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
      if (uuid) {
        onChange?.({ uuid, isPublic: nextIsPublic });
      }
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
              aria-label={t("urlLabel")}
              onFocus={(event) => event.currentTarget.select()}
              className="flex-1 min-w-0 px-4 py-3 bg-washi rounded-xl text-sm text-sumi border border-washi-dark"
            />
            <button type="button" onClick={() => copyShareUrl(shareUrl)} className="btn-secondary text-sm">
              {copied ? t("copied") : t("copy")}
            </button>
          </div>
          <button
            onClick={() => updateVisibility(false)}
            disabled={loading}
            className="inline-flex min-h-11 items-center self-start text-sm text-sumi-light underline disabled:opacity-50"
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
        <p role="alert" className="text-shu text-sm mt-2">{error}</p>
      )}
    </div>
  );
}
