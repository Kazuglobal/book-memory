"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { PencilIcon } from "@/components/Icons";
import { MAX_TITLE_LENGTH } from "@/lib/validation";

interface CoverFaceProps {
  title: string;
  coverImagePath: string | null;
  /** 題箋の下の行に出す名前。無ければ出さない。 */
  authorName?: string | null;
  /** 本棚での巻数（"01"）。本棚に並んでいる本だけ札を出す。 */
  volumeLabel?: string | null;
  /** 布の色。表紙の絵が無いときに見える。 */
  cloth?: { cloth: string; foil: string } | null;
  editable?: boolean;
  isEditingTitle?: boolean;
  editTitleValue?: string;
  onStartTitleEdit?: () => void;
  onChangeTitle?: (value: string) => void;
  onSaveTitle?: () => void;
  onCancelTitleEdit?: () => void;
  isSaving?: boolean;
}

/**
 * 絵本の表紙。本棚（/shelf）の正面の表紙と同じ作りにしている: 絵いっぱい、
 * 背の折り目、右上の巻数の札、白い題箋に青の「おもいだな」と明朝の題名。
 */
export default function CoverFace({
  title,
  coverImagePath,
  authorName = null,
  volumeLabel = null,
  cloth = null,
  editable = false,
  isEditingTitle = false,
  editTitleValue = "",
  onStartTitleEdit,
  onChangeTitle,
  onSaveTitle,
  onCancelTitleEdit,
  isSaving = false,
}: CoverFaceProps) {
  const t = useTranslations("book.cover");
  const clothStyle = cloth
    ? ({ "--cloth": cloth.cloth, "--foil": cloth.foil } as CSSProperties)
    : undefined;

  // Not role="img": that made the title and the owner's edit controls inside
  // it invisible to screen readers (axe nested-interactive, UX-12). The art is
  // the image; the title is real text.
  return (
    <div
      className="picture-book-cover w-full max-w-[420px] mx-auto aspect-[3/4.2] sm:min-h-[560px] select-none"
      style={clothStyle}
      data-testid="book-cover"
    >
      {coverImagePath ? (
        // 表紙の絵はそのまま <img>。canvas に描かないので、署名付き URL への
        // リダイレクト（別オリジン）でも問題にならない。
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverImagePath}
          alt={t("coverAria", { title })}
          className="archive-cover__art"
          draggable={false}
          decoding="async"
        />
      ) : (
        // 絵が1枚も無い本。待っても絵は来ないので「準備中」とは言わず、布の地に枠だけ出す。
        <div className="archive-cover__plain" aria-hidden="true" />
      )}
      {volumeLabel && <span className="archive-cover__badge">No.{volumeLabel}</span>}

      <div className="archive-cover__label">
        {editable && isEditingTitle ? (
          <div className="flex flex-col gap-2">
            <input
              type="text"
              aria-label={t("titleInputAria")}
              value={editTitleValue}
              onChange={(e) => onChangeTitle?.(e.target.value)}
              maxLength={MAX_TITLE_LENGTH}
              className="w-full rounded-lg border border-charcoal-light/30 bg-white px-2 py-1 text-base font-bold text-charcoal focus:outline-hidden focus:ring-2 focus:ring-lavender"
              autoFocus
            />
            <div className="flex items-center justify-between">
              <span className={`text-xs ${editTitleValue.length >= MAX_TITLE_LENGTH ? "text-red-500" : "text-charcoal-light/60"}`}>
                {editTitleValue.length} / {MAX_TITLE_LENGTH}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={onSaveTitle}
                  disabled={isSaving || editTitleValue.trim().length === 0}
                  className="min-h-8 rounded bg-lavender px-3 py-1 text-xs text-white hover:bg-lavender/80 disabled:opacity-40"
                  title={t("save")}
                >
                  {t("save")}
                </button>
                <button
                  type="button"
                  onClick={onCancelTitleEdit}
                  disabled={isSaving}
                  className="min-h-8 rounded bg-charcoal-light/20 px-3 py-1 text-xs text-charcoal hover:bg-charcoal-light/30 disabled:opacity-40"
                  title={t("cancelTooltip")}
                >
                  {t("cancelShort")}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="archive-cover__head">
              <p className="archive-cover__brand">{t("brand")}</p>
              {editable && (
                <button
                  type="button"
                  onClick={onStartTitleEdit}
                  className="edit-affordance archive-cover__edit"
                  data-edit-target="title"
                  title={t("editTitleTooltip")}
                  aria-label={t("editTitleAria")}
                >
                  <PencilIcon size={12} />
                  <span>{t("editTitleLabel")}</span>
                </button>
              )}
            </div>
            <h2 className="archive-cover__title">{title}</h2>
            {authorName && <p className="archive-cover__author">{authorName}</p>}
          </>
        )}
      </div>
    </div>
  );
}
