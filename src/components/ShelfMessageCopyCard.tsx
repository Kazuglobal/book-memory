"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { copyTextToClipboard } from "@/lib/clipboard";

type Props = {
  title: string;
  description: string;
  message: string;
  copyLabel?: string;
};

export default function ShelfMessageCopyCard({
  title,
  description,
  message,
  copyLabel,
}: Props) {
  const t = useTranslations("shelfManage");
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const effectiveCopyLabel = copyLabel ?? t("copyCard.copyDefault");

  const handleCopy = async () => {
    const didCopy = await copyTextToClipboard(message);
    setCopied(didCopy);
    setCopyFailed(!didCopy);

    if (didCopy) {
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm font-bold text-charcoal">{title}</p>
      <textarea
        readOnly
        value={message}
        rows={Math.min(10, message.split("\n").length + 1)}
        aria-label={title}
        className="w-full rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm leading-relaxed text-charcoal"
      />
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={handleCopy}
          className="btn-secondary self-start px-4 py-2 text-sm"
        >
          {copied ? t("copyCard.copied") : effectiveCopyLabel}
        </button>
        {copyFailed ? (
          <p className="text-xs text-shu" role="status">
            {t("copyCard.copyFailedHint")}
          </p>
        ) : null}
      </div>
      <p className="text-xs text-charcoal-light">{description}</p>
    </div>
  );
}
