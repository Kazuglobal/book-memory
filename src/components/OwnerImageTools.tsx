"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { readApiResponse } from "@/lib/clientApi";
import { PhotoUploadError, fileToUploadPng } from "@/lib/photoUpload";

/** いま画面に出ている、差し替えの対象。 */
export type OwnerImageTarget =
  | { kind: "cover"; uploaded: boolean }
  | { kind: "page"; pageId: string; pageNumber: number; uploaded: boolean };

export interface OwnerImageChange {
  imagePath: string | null;
  uploaded: boolean;
}

interface Props {
  bookId: string;
  /** null: いまの画面に替えられる絵が無い（「おしまい」の面など）。 */
  target: OwnerImageTarget | null;
  /** めくっている途中・本文の編集中は押せない。 */
  disabled?: boolean;
  onChanged(target: OwnerImageTarget, change: OwnerImageChange): void;
  /**
   * 写真を送っている・もどしている間は true。その間はページをめくらせない（結果の知らせが
   * 別のページの名前の下に出てしまう）。
   */
  onBusyChange?(busy: boolean): void;
}

/** 同じ URL のままだと <img> が読み直さないので、替えた後の URL に印を付ける。 */
function withVersion(path: string | null): string | null {
  return path ? `${path}${path.includes("?") ? "&" : "?"}v=${Date.now()}` : null;
}

/**
 * 持ち主が、いま見ている絵（表紙・ページ）を自分の写真に替える／AI の絵にもどす。
 * リーダーの道具の行に「絵をかえる」を 1 つ置き、押すと小さな紙が開く（スマホの
 * 1 画面リーダーの高さを使わない）。写真はブラウザで縮めて PNG にしてから送り、
 * サーバーが審査して通ったものだけ保存する。
 */
export default function OwnerImageTools({
  bookId,
  target,
  disabled = false,
  onChanged,
  onBusyChange,
}: Props) {
  const t = useTranslations("book.photo");
  const tCommon = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"upload" | "restore" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const targetKey = target ? (target.kind === "cover" ? "cover" : target.pageId) : null;

  const busyRef = useRef(onBusyChange);
  busyRef.current = onBusyChange;
  const isBusy = busy !== null;
  useEffect(() => {
    busyRef.current?.(isBusy);
  }, [isBusy]);

  // 別の絵へめくったら、前の絵についての知らせは消す。
  useEffect(() => {
    setError(null);
  }, [targetKey]);

  if (!target) {
    return null;
  }

  const endpoint =
    target.kind === "cover"
      ? `/api/books/${bookId}/cover`
      : `/api/books/${bookId}/pages/${target.pageId}/image`;
  const targetLabel =
    target.kind === "cover" ? t("targetCover") : t("targetPage", { pageNumber: target.pageNumber });

  const send = async (init: RequestInit, kind: "upload" | "restore") => {
    setBusy(kind);
    setError(null);
    try {
      const response = await fetch(endpoint, init);
      const json = await readApiResponse(response);
      if (!json.success) {
        setError(json.error ?? t("failed"));
        return;
      }
      onChanged(target, {
        imagePath: withVersion(json.data?.imagePath ?? null),
        uploaded: json.data?.uploaded === true,
      });
      setOpen(false);
      toggleRef.current?.focus();
    } catch {
      setError(tCommon("errors.network"));
    } finally {
      setBusy(null);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file || busy) return;
    setError(null);
    setBusy("upload");
    let png: Blob;
    try {
      png = await fileToUploadPng(file);
    } catch (problem) {
      setBusy(null);
      setError(
        problem instanceof PhotoUploadError && problem.problem === "tooLarge"
          ? t("tooLarge")
          : t("unreadable")
      );
      return;
    }
    await send({ method: "PUT", headers: { "Content-Type": "image/png" }, body: png }, "upload");
  };

  return (
    <div
      className="owner-image-tools"
      onKeyDown={(event) => {
        // Esc closes this panel only — never the sheet around the reader. While
        // a photo is on its way it does nothing (the result still has to land).
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          if (!busy) {
            setOpen(false);
            toggleRef.current?.focus();
          }
        }
      }}
    >
      <button
        ref={toggleRef}
        type="button"
        className="edit-affordance owner-image-tools__toggle"
        onClick={() => setOpen((value) => !value)}
        disabled={disabled}
        aria-expanded={open}
        aria-controls="owner-image-tools-panel"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="8.5" cy="10.5" r="1.5" />
          <path d="M21 16l-5-5-8 8" />
        </svg>
        <span>{t(target.kind === "cover" ? "replaceCover" : "replacePage")}</span>
        <span className="reader-edit-arrow" aria-hidden="true">↓</span>
      </button>

      {open && !disabled && (
        <div
          id="owner-image-tools-panel"
          className="owner-image-tools__panel"
          role="group"
          aria-label={t("panelAria", { target: targetLabel })}
        >
          <p className="owner-image-tools__target">
            {targetLabel}
            {target.uploaded && <span className="owner-image-tools__badge">{t("usingPhoto")}</span>}
          </p>
          <p className="owner-image-tools__note">{t("note")}</p>
          <div className="owner-image-tools__actions">
            <button
              type="button"
              className="owner-image-tools__action owner-image-tools__action--primary"
              onClick={() => fileRef.current?.click()}
              disabled={busy !== null}
            >
              {busy === "upload" ? t("uploading") : t("choose")}
            </button>
            {target.uploaded && (
              <button
                type="button"
                className="owner-image-tools__action"
                onClick={() => void send({ method: "DELETE" }, "restore")}
                disabled={busy !== null}
              >
                {busy === "restore" ? t("restoring") : t("restore")}
              </button>
            )}
            <button
              type="button"
              className="owner-image-tools__action"
              onClick={() => {
                setOpen(false);
                toggleRef.current?.focus();
              }}
              disabled={busy !== null}
            >
              {t("close")}
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-label={t("fileAria", { target: targetLabel })}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // 同じ写真を選び直しても change が起きるように空に戻す。
              event.target.value = "";
              void handleFile(file);
            }}
          />
          {busy === "upload" && (
            <p className="owner-image-tools__status" role="status">
              {t("reviewing")}
            </p>
          )}
          {error && (
            <p className="owner-image-tools__error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
