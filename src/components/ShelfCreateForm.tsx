"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { toDataURL } from "qrcode";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { copyTextToClipboard } from "@/lib/clipboard";
import TermsAgeConsent from "@/components/TermsAgeConsent";
import ShelfGroupsEditor from "@/components/ShelfGroupsEditor";
import { MAX_SHELF_GROUPS } from "@/lib/shelfGroups";
import { buildShelfInviteMessage } from "@/lib/shelfMessages";
import {
  AlertCircleIcon,
  BookOpenIcon,
  CheckIcon,
  ChevronRightIcon,
  LinkIcon,
  PencilIcon,
  ShareIcon,
} from "@/components/Icons";
import { readApiResponse } from "@/lib/clientApi";

type CreatedShelf = {
  id: string;
  name: string;
  eventDate: string | null;
  answerDeadline: string | null;
  description: string | null;
  groups?: string[];
  joinToken: string;
  shareUuid: string;
  createdAt: string;
};

const MAX_DESCRIPTION_LENGTH = 500;
const SUCCESS_VIEWS = ["invite", "shelf"] as const;
type SuccessView = (typeof SUCCESS_VIEWS)[number];

function CopyButton({ label, value }: { label: string; value: string }) {
  const t = useTranslations("shelfCreate");
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const handleCopy = async () => {
    const didCopy = await copyTextToClipboard(value);
    setCopied(didCopy);
    setCopyFailed(!didCopy);

    if (didCopy) {
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="flex flex-col gap-1 sm:items-end">
      <button
        type="button"
        onClick={handleCopy}
        className="btn-secondary text-sm px-4 py-2"
        aria-label={t("copy.ariaLabel", { label })}
      >
        {copied ? t("copy.done") : t("copy.action")}
      </button>
      {copyFailed ? (
        <p className="text-xs text-shu" role="status">
          {t("copy.manualFallback")}
        </p>
      ) : null}
    </div>
  );
}

function safeFileName(value: string): string {
  return value
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .slice(0, 80);
}

function QrCodeDownload({
  label,
  fileName,
  value,
}: {
  label: string;
  fileName: string;
  value: string;
}) {
  const t = useTranslations("shelfCreate");
  const [qrCodeUrl, setQrCodeUrl] = useState("");
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    setQrCodeUrl("");
    setHasError(false);

    toDataURL(value, {
      errorCorrectionLevel: "M",
      margin: 2,
      scale: 8,
      width: 320,
      color: {
        dark: "#2f2a3d",
        light: "#ffffff",
      },
    })
      .then((dataUrl) => {
        if (isCurrent) setQrCodeUrl(dataUrl);
      })
      .catch(() => {
        if (isCurrent) setHasError(true);
      });

    return () => {
      isCurrent = false;
    };
  }, [value]);

  const handleDownload = () => {
    if (!qrCodeUrl) return;

    const link = document.createElement("a");
    link.href = qrCodeUrl;
    link.download = `${safeFileName(fileName)}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-charcoal/10 bg-white/80 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-4">
        <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-xl border border-charcoal/10 bg-white p-2">
          {qrCodeUrl ? (
            <img
              src={qrCodeUrl}
              alt={t("qr.imageAlt", { label })}
              className="h-full w-full"
            />
          ) : (
            <span className="text-center text-xs text-charcoal-light">
              {hasError ? t("qr.createFailed") : t("qr.creating")}
            </span>
          )}
        </div>
        <div className="space-y-1">
          <p className="text-sm font-bold text-charcoal">
            {t("qr.heading", { label })}
          </p>
          <p className="text-xs leading-relaxed text-charcoal-light">
            {t("qr.hint")}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleDownload}
        disabled={!qrCodeUrl}
        className="btn-secondary px-4 py-2 text-sm disabled:opacity-50"
        aria-label={t("qr.downloadAriaLabel", { label })}
      >
        {t("qr.download")}
      </button>
    </div>
  );
}

function UrlShareBlock({
  description,
  fileName,
  label,
  value,
}: {
  description: string;
  fileName: string;
  label: string;
  value: string;
}) {
  const t = useTranslations("shelfCreate");

  return (
    <div className="space-y-3">
      <p className="text-sm font-bold text-charcoal">{label}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          readOnly
          value={value}
          aria-label={t("urlShare.inputAriaLabel", { label })}
          className="flex-1 rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
        />
        <CopyButton label={label} value={value} />
      </div>
      <p className="text-xs text-charcoal-light">{description}</p>
      <QrCodeDownload label={label} fileName={fileName} value={value} />
    </div>
  );
}

export default function ShelfCreateForm() {
  const t = useTranslations("shelfCreate");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const locale = useLocale();
  const [name, setName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [eventDate, setEventDate] = useState("");
  const [answerDeadline, setAnswerDeadline] = useState("");
  const [description, setDescription] = useState("");
  const [groups, setGroups] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdShelf, setCreatedShelf] = useState<CreatedShelf | null>(null);
  const [successView, setSuccessView] = useState<SuccessView>("invite");
  const [expandedShareTool, setExpandedShareTool] = useState<
    "url" | "qr" | null
  >(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteCopyFailed, setInviteCopyFailed] = useState(false);

  const formatShelfDate = (value: string | null): string | null =>
    value
      ? format.dateTime(new Date(value), {
          month: "numeric",
          day: "numeric",
          timeZone: "UTC",
        })
      : null;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const joinUrl = useMemo(
    () => (createdShelf ? `${origin}/join/${createdShelf.joinToken}` : ""),
    [createdShelf, origin],
  );
  const shareUrl = useMemo(
    () => (createdShelf ? `${origin}/shelf/${createdShelf.shareUuid}` : ""),
    [createdShelf, origin],
  );
  const inviteMessage = useMemo(
    () =>
      createdShelf
        ? buildShelfInviteMessage(
            {
              shelfName: createdShelf.name,
              eventDate: createdShelf.eventDate,
              answerDeadline: createdShelf.answerDeadline,
              joinUrl,
              shareUrl,
            },
            locale,
          )
        : "",
    [createdShelf, joinUrl, shareUrl, locale],
  );

  const handleInviteCopy = async () => {
    const didCopy = await copyTextToClipboard(inviteMessage);
    setInviteCopied(didCopy);
    setInviteCopyFailed(!didCopy);

    if (didCopy) {
      setTimeout(() => setInviteCopied(false), 6000);
    }
  };

  const showSuccessView = (view: SuccessView) => {
    setSuccessView(view);
    setExpandedShareTool(null);
  };

  // タブの定石: 矢印と Home/End でタブを移って選び、Tab で止まるのは選択中のタブだけ。
  // 修飾キー付き（Alt+← の「戻る」、Ctrl+Home など）はブラウザに任せる。
  const handleSuccessTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    view: SuccessView,
  ) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const index = SUCCESS_VIEWS.indexOf(view);
    const nextIndex =
      event.key === "ArrowRight" ? (index + 1) % SUCCESS_VIEWS.length
      : event.key === "ArrowLeft" ? (index - 1 + SUCCESS_VIEWS.length) % SUCCESS_VIEWS.length
      : event.key === "Home" ? 0
      : event.key === "End" ? SUCCESS_VIEWS.length - 1
      : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const next = SUCCESS_VIEWS[nextIndex];
    showSuccessView(next);
    event.currentTarget
      .closest('[role="tablist"]')
      ?.querySelector<HTMLElement>(`[data-success-view="${next}"]`)
      ?.focus();
  };

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!termsAccepted) return;
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/shelves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          eventDate: eventDate || undefined,
          answerDeadline: answerDeadline || undefined,
          description: description.trim() || undefined,
          groups: groups.length > 0 ? groups : undefined,
        }),
      });
      const json = await readApiResponse(response);

      if (!json.success) {
        setError(json.error || t("errors.createFailed"));
        return;
      }

      setCreatedShelf(json.data.shelf as CreatedShelf);
    } catch {
      setError(tCommon("errors.network"));
    } finally {
      setLoading(false);
    }
  };

  if (createdShelf) {
    const eventDateLabel = formatShelfDate(createdShelf.eventDate);
    const answerDeadlineLabel = formatShelfDate(createdShelf.answerDeadline);
    const joinUrlLabel = t("success.invite.joinUrlLabel");

    return (
      <div className="shelf-success-hub animate-fade-up">
        <section
          className="shelf-success-hero"
          aria-labelledby="shelf-success-title"
        >
          <span className="shelf-success-check" aria-hidden>
            <CheckIcon size={27} />
          </span>
          <h2 id="shelf-success-title" className="app-display">
            {t("success.title")}
          </h2>
          <p>{t("success.lead")}</p>
          <strong className="app-display">{createdShelf.name}</strong>
          {eventDateLabel || answerDeadlineLabel ? (
            <dl className="shelf-success-meta">
              {eventDateLabel ? (
                <div>
                  <dt>{t("success.meta.event")}</dt>
                  <dd>{eventDateLabel}</dd>
                </div>
              ) : null}
              {answerDeadlineLabel ? (
                <div>
                  <dt>{t("success.meta.answerDeadline")}</dt>
                  <dd>{answerDeadlineLabel}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </section>

        <div
          className="shelf-success-tabs"
          role="tablist"
          aria-label={t("success.tablistLabel")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={successView === "invite"}
            aria-controls="shelf-invite-panel"
            id="shelf-invite-tab"
            tabIndex={successView === "invite" ? 0 : -1}
            data-success-view="invite"
            onClick={() => showSuccessView("invite")}
            onKeyDown={(event) => handleSuccessTabKeyDown(event, "invite")}
          >
            <LinkIcon size={20} />
            {t("success.inviteTab")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={successView === "shelf"}
            aria-controls="shelf-view-panel"
            id="shelf-view-tab"
            tabIndex={successView === "shelf" ? 0 : -1}
            data-success-view="shelf"
            onClick={() => showSuccessView("shelf")}
            onKeyDown={(event) => handleSuccessTabKeyDown(event, "shelf")}
          >
            <BookOpenIcon size={20} />
            {t("success.shelfTab")}
          </button>
        </div>

        {successView === "invite" ? (
          <section
            className="shelf-success-panel"
            role="tabpanel"
            id="shelf-invite-panel"
            aria-labelledby="shelf-invite-tab"
          >
            <div className="shelf-success-panel-heading">
              <p className="shelf-success-kicker">
                {t("success.invite.kicker")}
              </p>
              <p>{t("success.invite.lead")}</p>
            </div>

            <button
              type="button"
              onClick={handleInviteCopy}
              className="shelf-success-primary"
            >
              {inviteCopied ? <CheckIcon size={21} /> : <LinkIcon size={21} />}
              {inviteCopied
                ? t("success.invite.copied")
                : t("success.invite.copyButton")}
            </button>
            <p
              className="shelf-success-copy-hint"
              role="status"
              aria-live="polite"
            >
              {inviteCopyFailed
                ? t("success.invite.hintFailed")
                : inviteCopied
                  ? t("success.invite.hintCopied")
                  : t("success.invite.hintDefault")}
            </p>

            <div className="shelf-success-tools">
              <button
                type="button"
                className="shelf-success-tool"
                aria-expanded={expandedShareTool === "url"}
                aria-controls="join-url-tool"
                onClick={() =>
                  setExpandedShareTool(
                    expandedShareTool === "url" ? null : "url",
                  )
                }
              >
                <span>
                  <LinkIcon size={22} />
                </span>
                <span>
                  <strong>{t("success.invite.urlToolTitle")}</strong>
                  <small>{t("success.invite.urlToolHint")}</small>
                </span>
                <ChevronRightIcon size={19} />
              </button>
              {expandedShareTool === "url" ? (
                <div id="join-url-tool" className="shelf-success-tool-panel">
                  <p className="text-sm font-bold text-charcoal">
                    {joinUrlLabel}
                  </p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input
                      readOnly
                      value={joinUrl}
                      aria-label={t("urlShare.inputAriaLabel", {
                        label: joinUrlLabel,
                      })}
                      className="flex-1 rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
                    />
                    <CopyButton label={joinUrlLabel} value={joinUrl} />
                  </div>
                  <p className="mt-2 text-xs text-charcoal-light">
                    {t("success.invite.joinUrlHint")}
                  </p>
                </div>
              ) : null}

              <button
                type="button"
                className="shelf-success-tool"
                aria-expanded={expandedShareTool === "qr"}
                aria-controls="join-qr-tool"
                onClick={() =>
                  setExpandedShareTool(expandedShareTool === "qr" ? null : "qr")
                }
              >
                <span aria-hidden>
                  <ShareIcon size={22} />
                </span>
                <span>
                  <strong>{t("success.invite.qrToolTitle")}</strong>
                  <small>{t("success.invite.qrToolHint")}</small>
                </span>
                <ChevronRightIcon size={19} />
              </button>
              {expandedShareTool === "qr" ? (
                <div id="join-qr-tool" className="shelf-success-tool-panel">
                  <QrCodeDownload
                    label={joinUrlLabel}
                    fileName={t("success.invite.joinQrFileName", {
                      name: createdShelf.name,
                    })}
                    value={joinUrl}
                  />
                </div>
              ) : null}
            </div>
          </section>
        ) : (
          <section
            className="shelf-success-panel"
            role="tabpanel"
            id="shelf-view-panel"
            aria-labelledby="shelf-view-tab"
          >
            <div className="shelf-success-panel-heading">
              <p className="shelf-success-kicker">{t("success.view.kicker")}</p>
              <p>{t("success.view.lead")}</p>
            </div>
            <a
              href={`/shelf/${createdShelf.shareUuid}`}
              className="shelf-success-primary"
            >
              <BookOpenIcon size={22} />
              {t("success.view.openShelf")}
            </a>
            <div className="shelf-success-view-share">
              <UrlShareBlock
                label={t("success.view.shareUrlLabel")}
                value={shareUrl}
                fileName={t("success.view.shareQrFileName", {
                  name: createdShelf.name,
                })}
                description={t("success.view.shareUrlDescription")}
              />
            </div>
          </section>
        )}

        <aside className="shelf-success-management">
          <AlertCircleIcon size={23} />
          <div>
            <strong>{t("success.management.title")}</strong>
            <p>{t("success.management.hint")}</p>
          </div>
          <a href={`/shelf/${createdShelf.shareUuid}`}>
            <BookOpenIcon size={20} />
            {t("success.management.openShelf")}
          </a>
        </aside>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="shelf-create-flow" aria-label={t("flow.label")}>
        <li>
          <span aria-hidden>
            <PencilIcon size={18} />
          </span>
          <strong>{t("flow.create.title")}</strong>
          <small>{t("flow.create.caption")}</small>
        </li>
        <li>
          <span aria-hidden>
            <LinkIcon size={18} />
          </span>
          <strong>{t("flow.share.title")}</strong>
          <small>{t("flow.share.caption")}</small>
        </li>
        <li>
          <span aria-hidden>
            <BookOpenIcon size={18} />
          </span>
          <strong>{t("flow.collect.title")}</strong>
          <small>{t("flow.collect.caption")}</small>
        </li>
      </ol>

      <form
        onSubmit={handleCreate}
        aria-busy={loading}
        className="shelf-create-form flex flex-col gap-5"
      >
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="shelf-name"
              className="text-base font-bold text-ink"
            >
              {t("form.nameLabel")}
            </label>
            <span className="rounded-md border border-accent/50 px-2 py-0.5 text-xs font-bold leading-5 text-accent-deep">
              {t("form.requiredBadge")}
            </span>
          </div>
          <input
            id="shelf-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("form.namePlaceholder")}
            required
            autoComplete="off"
            className="shelf-create-input"
          />
        </div>

        <details className="shelf-create-optional group">
          <summary>
            <span>
              <strong>{t("form.optionalSummary")}</strong>
              <small>{t("form.optionalBadge")}</small>
            </span>
          </summary>
          <div className="shelf-create-optional__content">
            <div className="space-y-1.5">
              <label
                htmlFor="shelf-event-date"
                className="text-sm font-bold text-ink"
              >
                {t("form.eventDateLabel")}
              </label>
              <p className="text-xs leading-relaxed text-ink-3">
                {t("form.eventDateHint")}
              </p>
              <input
                id="shelf-event-date"
                type="date"
                value={eventDate}
                onChange={(event) => setEventDate(event.target.value)}
                className="shelf-create-input"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="shelf-answer-deadline"
                className="text-sm font-bold text-ink"
              >
                {t("form.answerDeadlineLabel")}
              </label>
              <p className="text-xs leading-relaxed text-ink-3">
                {t("form.answerDeadlineHint")}
              </p>
              <input
                id="shelf-answer-deadline"
                type="date"
                value={answerDeadline}
                onChange={(event) => setAnswerDeadline(event.target.value)}
                className="shelf-create-input"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="shelf-description"
                className="text-sm font-bold text-ink"
              >
                {t("form.descriptionLabel")}
              </label>
              <textarea
                id="shelf-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={MAX_DESCRIPTION_LENGTH}
                rows={3}
                placeholder={t("form.descriptionPlaceholder")}
                className="shelf-create-input min-h-28 resize-y"
              />
            </div>
            <ShelfGroupsEditor
              id="shelf-groups"
              label={t("form.groupsLabel")}
              hint={t("form.groupsHint", { max: MAX_SHELF_GROUPS })}
              groups={groups}
              onChange={setGroups}
              inputClassName="shelf-create-input flex-1"
            />
          </div>
        </details>

        <section className="space-y-3" aria-labelledby="shelf-preview-title">
          <div>
            <h2
              id="shelf-preview-title"
              className="text-base font-bold text-ink"
            >
              {t("form.preview.title")}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-3">
              {t("form.preview.lead")}
            </p>
          </div>
          <div className="shelf-create-preview">
            <div className="shelf-create-preview__copy">
              <p className="app-display text-[16px] text-ink sm:text-2xl">
                {t("form.preview.cardTitle")}
              </p>
              <p className="text-xs leading-loose text-ink-2 sm:text-sm">
                {t.rich("form.preview.cardLead", { br: () => <br /> })}
              </p>
              <span>{t("form.preview.cardBadge")}</span>
            </div>
            <Image
              src="/shelf-create-preview.png"
              alt={t("form.preview.imageAlt")}
              width={1862}
              height={845}
              sizes="(max-width: 639px) 44vw, 280px"
              className="shelf-create-preview__image"
              priority
            />
          </div>
        </section>

        <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-3 sm:text-xs">
          {t("form.aiDisclosure")}
        </p>
        {error && (
          <div
            className="bg-[#fff1ee] text-[#9d3328] px-4 py-3 rounded-xl text-sm border border-[#c0392b]/20"
            role="alert"
            aria-live="assertive"
          >
            {error}
          </div>
        )}
        <TermsAgeConsent
          id="shelf-terms-consent"
          checked={termsAccepted}
          onChange={setTermsAccepted}
        />
        <button
          type="submit"
          disabled={loading || !name.trim() || !termsAccepted}
          className="shelf-create-submit"
        >
          {loading ? t("form.submitLoading") : t("form.submit")}
        </button>
      </form>
    </div>
  );
}
