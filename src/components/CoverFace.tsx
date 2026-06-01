"use client";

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
  return (
    <div className="picture-book-cover h-full min-h-[420px] sm:min-h-[560px] p-3 sm:p-4">
      <div className="picture-book-cover__spine" aria-hidden="true" />
      <div className="picture-book-cover__corner picture-book-cover__corner--top" aria-hidden="true" />
      <div className="picture-book-cover__corner picture-book-cover__corner--bottom" aria-hidden="true" />
      <div className="picture-book-cover__panel">
        {coverImagePath ? (
          <img
            src={coverImagePath}
            alt="表紙"
            className="picture-book-cover__image"
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-charcoal-light">
            表紙イラストを準備中
          </div>
        )}
        <div className="picture-book-cover__title-strip">
          {editable && isEditingTitle ? (
            <div className="flex flex-col gap-2">
              <input
                type="text"
                value={editTitleValue}
                onChange={(e) => onChangeTitle?.(e.target.value)}
                maxLength={MAX_TITLE_LENGTH}
                className="w-full rounded-lg border border-charcoal-light/30 bg-washi px-2 py-1 text-xl font-bold text-charcoal focus:outline-none focus:ring-2 focus:ring-lavender"
                autoFocus
              />
              <div className="flex items-center justify-between">
                <span className={`text-xs ${editTitleValue.length >= MAX_TITLE_LENGTH ? "text-red-500" : "text-charcoal-light/60"}`}>
                  {editTitleValue.length} / {MAX_TITLE_LENGTH}
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={onSaveTitle}
                    disabled={isSaving || editTitleValue.trim().length === 0}
                    className="rounded-lg bg-lavender p-1.5 text-white hover:bg-lavender/80 disabled:opacity-40"
                    title="保存"
                  >
                    <CheckIcon size={16} />
                  </button>
                  <button
                    onClick={onCancelTitleEdit}
                    disabled={isSaving}
                    className="rounded-lg bg-charcoal-light/20 p-1.5 text-charcoal hover:bg-charcoal-light/30 disabled:opacity-40"
                    title="キャンセル"
                  >
                    <XMarkIcon size={16} />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              {editable && (
                <div className="mb-2 flex justify-end">
                  <button
                    onClick={onStartTitleEdit}
                    className="edit-affordance"
                    title="タイトルを編集"
                    aria-label="タイトルを編集できます"
                  >
                    <PencilIcon size={16} />
                    <span>編集</span>
                  </button>
                </div>
              )}
              <h2 className="text-2xl sm:text-3xl font-bold text-charcoal leading-tight line-clamp-2">
                {title}
              </h2>
              <p className="mt-1 text-[10px] sm:text-xs font-bold tracking-[0.2em] text-charcoal-light/60">
                OMOIDE EHON
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="picture-book-cover__page-block" aria-hidden="true" />
    </div>
  );
}
