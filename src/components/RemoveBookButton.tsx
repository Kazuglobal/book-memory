"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

type Props = {
  bookId: string;
  title: string;
  authorName: string | null;
  disabled?: boolean;
  /** card: 棚カード下端の帯 / pill: 3D HUD の丸ボタン */
  variant: "card" | "pill";
  onConfirm(): void;
};

const TRIGGER_CLASS = {
  card:
    "w-full rounded-b-3xl border-t border-[#c0392b]/15 bg-[#fff1ee]/60 px-4 py-2 text-xs font-bold text-[#9d3328] hover:bg-[#fff1ee]",
  pill:
    "rounded-full border border-[#c0392b]/25 bg-[#fff1ee]/80 px-4 py-2 text-xs font-bold text-[#9d3328] transition-opacity hover:opacity-80 disabled:opacity-40",
} as const;

// 他人の絵本を棚から外す操作なので、1クリックでは実行せず二段階にする。
export default function RemoveBookButton({
  bookId,
  title,
  authorName,
  disabled = false,
  variant,
  onConfirm,
}: Props) {
  const t = useTranslations("shelfView");
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setConfirming(true);
        }}
        disabled={disabled}
        className={TRIGGER_CLASS[variant]}
        data-testid={`remove-book-${bookId}`}
      >
        {t("remove.button")}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label={t("remove.button")}
      className={
        variant === "card"
          ? "flex flex-col gap-2 rounded-b-3xl border-t border-[#c0392b]/15 bg-[#fff1ee]/60 px-4 py-3"
          : "pointer-events-auto flex flex-col gap-2 rounded-2xl border border-[#c0392b]/25 bg-[#fff1ee] px-4 py-3"
      }
    >
      <p className="text-xs font-bold text-[#9d3328]">
        {t("remove.confirmTitle", {
          authorName: authorName || t("card.anonymous"),
          title,
        })}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setConfirming(false);
            onConfirm();
          }}
          disabled={disabled}
          className="rounded-full bg-[#9d3328] px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
          data-testid={`remove-book-confirm-${bookId}`}
        >
          {t("remove.confirmButton")}
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setConfirming(false);
          }}
          className="rounded-full border border-[#9d3328]/30 px-4 py-2 text-xs font-bold text-[#9d3328]"
          data-testid={`remove-book-cancel-${bookId}`}
        >
          {t("remove.cancel")}
        </button>
      </div>
    </div>
  );
}
