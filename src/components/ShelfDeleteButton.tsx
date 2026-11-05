"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { readApiResponse } from "@/lib/clientApi";

type Props = {
  shelfId: string;
};

export default function ShelfDeleteButton({ shelfId }: Props) {
  const t = useTranslations("shelfManage");
  const tCommon = useTranslations("common");
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/shelves/${shelfId}`, {
        method: "DELETE",
      });
      const json = await readApiResponse(response);

      if (!json.success) {
        setError(json.error || t("delete.errors.deleteFailed"));
        setLoading(false);
        setConfirming(false);
        return;
      }

      window.location.href = "/";
    } catch {
      setError(tCommon("errors.network"));
      setLoading(false);
      setConfirming(false);
    }
  };

  if (confirming) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-bold text-charcoal">{t("delete.confirmTitle")}</p>
        {error && (
          <p className="text-sm text-shu" role="alert">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleDelete}
            disabled={loading}
            className="rounded-2xl bg-shu px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {loading ? t("delete.deleting") : t("delete.confirmButton")}
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              setError(null);
            }}
            disabled={loading}
            className="rounded-2xl border border-charcoal/20 px-4 py-2 text-sm font-bold text-charcoal disabled:opacity-50"
          >
            {t("delete.cancel")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p className="text-sm text-shu" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded-2xl border border-shu px-4 py-2 text-sm font-bold text-shu"
      >
        {t("delete.button")}
      </button>
    </div>
  );
}
