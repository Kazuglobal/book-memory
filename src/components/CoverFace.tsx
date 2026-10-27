"use client";

import { useTranslations } from "next-intl";
import { CheckIcon, PencilIcon, XMarkIcon } from "@/components/Icons";
import { MAX_TITLE_LENGTH } from "@/lib/validation";

interface CoverFaceProps {
  title: string;
  coverImagePath: string | null;
  editable?: boolean;
  isEditingTitle?: boolean;
  editTitleValue?: string;
  onStartTitleEdit?: () => void;
  onChangeTitle?: (value: string) => void;
  onSaveTitle?: () => void;
  onCancelTitleEdit?: () => void;
  isSaving?: boolean;
}

export default function CoverFace({
  title,
  coverImagePath,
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
  // Not role="img": that made the title and the owner's edit controls inside
  // it invisible to screen readers (axe nested-interactive, UX-12). The art is
  // the image; the title is real text.
  return (
    <div className="picture-book-cover w-full max-w-[420px] mx-auto aspect-[3/4.2] min-h-[300px] sm:min-h-[560px] relative overflow-hidden select-none">
      {/* 3D Spine and creasing */}
      <div className="realistic-book-card__spine" style={{ width: 20 }} />
      <div className="realistic-book-card__crease" style={{ left: 20 }} />
      
      {/* Page stacks visible on the edges of the cover */}
      <div className="realistic-book-card__pages-right" style={{ width: 8, top: 8, bottom: 8 }} />
      <div className="realistic-book-card__pages-bottom" style={{ height: 8, left: 24, right: 8 }} />

      {/* Outer cloth background covering the book face (offset by spine) */}
      <div className="absolute inset-0 left-[20px] right-[8px] bottom-[8px] top-0 overflow-hidden bg-[#1c2b30] shadow-inner">
        {/* Cloth pattern texture overlay */}
        <div className="realistic-book-card__cloth" style={{ opacity: 0.45 }} />

        {/* Embossed pressed border frame */}
        <div className="realistic-book-card__pressed-frame" style={{ inset: "16px 14px 14px 16px" }} />
        
        {/* Ambient lighting glare */}
        <div className="realistic-book-card__glare" />

        {/* Cover Art Image */}
        {coverImagePath ? (
          <img
            src={coverImagePath}
            alt={t("coverAria", { title })}
            className="w-full h-full object-cover transition-transform duration-500 hover:scale-102"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-charcoal/10 text-white/50 font-bold text-lg">
            {t("coverPreparing")}
          </div>
        )}

        {/* Classic pasted title label (題箋): cream paper, thin double rule */}
        <div className="absolute left-6 right-6 bottom-8 p-4 bg-gradient-to-b from-[#fffdfa] to-[#f6efdf] border border-[#b8a06c]/70 rounded-[3px] shadow-[0_6px_18px_rgba(0,0,0,0.35)] ring-1 ring-inset ring-[#b8a06c]/40 ring-offset-2 ring-offset-[#fffdfa] text-center z-10">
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
            <div>
              {editable && (
                <div className="mb-1 flex justify-end">
                  <button
                    type="button"
                    onClick={onStartTitleEdit}
                    className="edit-affordance scale-90"
                    title={t("editTitleTooltip")}
                    aria-label={t("editTitleAria")}
                  >
                    <PencilIcon size={12} />
                    <span>{t("edit")}</span>
                  </button>
                </div>
              )}
              <p className="text-[10px] font-bold text-[#8a6a36] tracking-[0.3em] mb-1 font-serif">{t("brand")}</p>
              <h2 className="text-xl sm:text-2xl font-bold text-charcoal leading-tight font-serif select-none line-clamp-2 tracking-wide">
                {title}
              </h2>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
