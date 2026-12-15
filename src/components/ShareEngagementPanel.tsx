"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  ChatBubbleIcon,
  HeartIcon,
  ShareIcon,
  SpinnerIcon,
} from "@/components/Icons";
import {
  MAX_COMMENT_BODY_LENGTH,
  MAX_COMMENT_DISPLAY_NAME_LENGTH,
} from "@/lib/validation";
import type { SupportedLocale } from "@/lib/i18n";
import { localizedPathname } from "@/lib/localeResolution";
import { safeGetLocalStorage, safeSetLocalStorage } from "@/lib/browserStorage";
import { localizedCommentAuthor } from "@/lib/commentAuthor";
import { getStoredDisplayName, storeDisplayName } from "@/lib/displayName";
import type { BookCommentData, BookEngagementData } from "@/types";
import { readApiResponse } from "@/lib/clientApi";
import { copyTextToClipboard } from "@/lib/clipboard";

const VISITOR_ID_STORAGE_KEY = "ehon_engagement_visitor_id";
/** How long a "done" notice stays up before it clears itself. */
const NOTICE_VISIBLE_MS = 5000;

function createVisitorId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `visitor_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function getOrCreateVisitorId(): string {
  const existing = safeGetLocalStorage(VISITOR_ID_STORAGE_KEY);
  if (existing) return existing;

  const next = createVisitorId();
  safeSetLocalStorage(VISITOR_ID_STORAGE_KEY, next);
  return next;
}

function getCommentAvatarLabel(displayName: string, fallback: string): string {
  return displayName.trim().slice(0, 1).toUpperCase() || fallback;
}

export default function ShareEngagementPanel({
  shareUuid,
}: {
  shareUuid: string;
}) {
  const t = useTranslations("shareEngagement");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const locale = useLocale() as SupportedLocale;
  const [visitorId, setVisitorId] = useState<string | null>(null);
  const [engagement, setEngagement] = useState<BookEngagementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [likeSaving, setLikeSaving] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [commentSaving, setCommentSaving] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const commentsButtonRef = useRef<HTMLButtonElement>(null);
  const closeCommentsRef = useRef<HTMLButtonElement>(null);
  const commentsDrawerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!commentsOpen) return;
    closeCommentsRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCommentsOpen(false);
      } else if (event.key === "Tab") {
        const focusable = Array.from(
          commentsDrawerRef.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href]',
          ) ?? [],
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      commentsButtonRef.current?.focus();
    };
  }, [commentsOpen]);

  // The sheet is fixed to the bottom of the screen and its form sits at the
  // bottom of the sheet. An on-screen keyboard covers exactly that part: the
  // layout viewport (and dvh) does not shrink for it on iOS. Follow the visual
  // viewport instead: --kb lifts the sheet above the keyboard, --vv-h caps its
  // height to what is really visible (see .share-comment-drawer in globals.css).
  useEffect(() => {
    const drawer = commentsDrawerRef.current;
    const viewport = typeof window === "undefined" ? null : window.visualViewport;
    if (!commentsOpen || !drawer || !viewport) return;
    const update = () => {
      const keyboard = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      drawer.style.setProperty("--kb", `${Math.round(keyboard)}px`);
      drawer.style.setProperty("--vv-h", `${Math.round(viewport.height)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      drawer.style.removeProperty("--kb");
      drawer.style.removeProperty("--vv-h");
    };
  }, [commentsOpen]);

  useEffect(() => {
    setVisitorId(getOrCreateVisitorId());
    const storedName = getStoredDisplayName();
    if (storedName) {
      setDisplayName(
        (current) =>
          current || storedName.slice(0, MAX_COMMENT_DISPLAY_NAME_LENGTH),
      );
    }
  }, []);

  // A notice that something worked goes away by itself: on a phone it sits
  // over the page text, and nothing else ever cleared it. Errors stay until
  // the next action. `notice` remembers which text was raised as a notice.
  const [notice, setNotice] = useState<string | null>(null);
  const showNotice = useCallback((text: string) => {
    setNotice(text);
    setMessage(text);
  }, []);
  useEffect(() => {
    if (!message || message !== notice) return;
    const timer = setTimeout(() => setMessage(null), NOTICE_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [message, notice]);

  const fetchEngagement = useCallback(async () => {
    if (!visitorId) return;

    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/share/${shareUuid}/engagement?visitorId=${encodeURIComponent(visitorId)}`,
      );
      const json = await readApiResponse(res);
      if (!json.success) {
        setMessage(json.error ?? t("messages.loadFailed"));
        return;
      }
      setEngagement(json.data);
    } catch {
      setMessage(tCommon("errors.network"));
    } finally {
      setLoading(false);
    }
  }, [shareUuid, visitorId, t, tCommon]);

  useEffect(() => {
    fetchEngagement();
  }, [fetchEngagement]);

  const comments = useMemo<BookCommentData[]>(
    () => engagement?.comments ?? [],
    [engagement],
  );

  const toggleLike = async () => {
    if (!visitorId || !engagement || likeSaving) return;

    const nextLiked = !engagement.viewerLiked;
    const previous = engagement;
    setLikeSaving(true);
    setMessage(null);
    setEngagement({
      ...engagement,
      viewerLiked: nextLiked,
      likeCount: Math.max(0, engagement.likeCount + (nextLiked ? 1 : -1)),
    });

    try {
      const res = await fetch(`/api/share/${shareUuid}/like`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId, liked: nextLiked }),
      });
      const json = await readApiResponse(res);
      if (!json.success) {
        setEngagement(previous);
        setMessage(json.error ?? t("messages.likeFailed"));
        return;
      }
      setEngagement((current) =>
        current
          ? {
              ...current,
              likeCount: json.data.likeCount,
              viewerLiked: json.data.viewerLiked,
            }
          : current,
      );
    } catch {
      setEngagement(previous);
      setMessage(tCommon("errors.network"));
    } finally {
      setLikeSaving(false);
    }
  };

  const submitComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!visitorId || commentSaving) return;

    const body = commentBody.trim();
    if (!body) {
      setMessage(t("messages.commentRequired"));
      return;
    }
    const submittedDisplayName = displayName
      .trim()
      .slice(0, MAX_COMMENT_DISPLAY_NAME_LENGTH);

    setCommentSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/share/${shareUuid}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId,
          displayName: submittedDisplayName,
          body,
        }),
      });
      const json = await readApiResponse(res);
      if (!json.success) {
        setMessage(json.error ?? t("messages.commentFailed"));
        return;
      }

      setEngagement((current) =>
        current
          ? {
              ...current,
              commentCount: json.data.commentCount,
              comments: [json.data.comment, ...current.comments].slice(0, 20),
            }
          : current,
      );
      storeDisplayName(submittedDisplayName);
      setCommentBody("");
      setCommentsOpen(true);
      showNotice(t("messages.commentAdded"));
    } catch {
      setMessage(tCommon("errors.network"));
    } finally {
      setCommentSaving(false);
    }
  };

  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(
    null,
  );
  const [confirmingCommentId, setConfirmingCommentId] = useState<string | null>(null);
  const deleteComment = async (commentId: string) => {
    if (deletingCommentId) return;
    setConfirmingCommentId(null);
    setDeletingCommentId(commentId);
    setMessage(null);
    try {
      const res = await fetch(`/api/share/${shareUuid}/comments/${commentId}`, {
        method: "DELETE",
      });
      const json = await readApiResponse(res);
      if (!json.success) {
        // 404: already deleted elsewhere (another tab or moderator). Resync
        // instead of leaving the stale comment in the list; fetchEngagement
        // clears the message, so it runs first.
        if (res.status === 404) await fetchEngagement();
        setMessage(json.error ?? t("messages.commentDeleteFailed"));
        return;
      }

      setEngagement((current) =>
        current
          ? {
              ...current,
              commentCount: json.data.commentCount,
              comments: current.comments.filter(
                (comment) => comment.id !== commentId,
              ),
            }
          : current,
      );
      showNotice(t("messages.commentDeleted"));
    } catch {
      setMessage(tCommon("errors.network"));
    } finally {
      setDeletingCommentId(null);
    }
  };

  const likeCount = engagement?.likeCount ?? 0;
  const commentCount = engagement?.commentCount ?? 0;

  const shareCurrentPage = async () => {
    setMessage(null);
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: t("shareTitle"), url: shareUrl });
        return;
      } catch (error) {
        // Closing the share sheet is the reader's choice, not a failure (UX-11).
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    // Only say "copied" when the copy really happened.
    const copied = await copyTextToClipboard(shareUrl);
    if (copied) {
      showNotice(t("messages.shareCopied"));
    } else {
      setMessage(t("messages.shareCopyFailed"));
    }
  };

  const [reporting, setReporting] = useState(false);
  const [confirmingReport, setConfirmingReport] = useState(false);
  const reportContent = async () => {
    if (reporting) return;
    setConfirmingReport(false);
    setReporting(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/share/${shareUuid}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await readApiResponse(res);
      if (json.success) {
        showNotice(json.data?.message ?? t("reportThanks"));
      } else {
        setMessage(json.error ?? t("messages.reportFailed"));
      }
    } catch {
      setMessage(tCommon("errors.network"));
    } finally {
      setReporting(false);
    }
  };

  return (
    <aside
      className="share-engagement-panel"
      aria-label={t("panelAria")}
      onWheel={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      onTouchEnd={(event) => event.stopPropagation()}
    >
      <div className="share-engagement-actions">
        <button
          type="button"
          className={`share-engagement-action ${engagement?.viewerLiked ? "share-engagement-action--active" : ""}`}
          onClick={toggleLike}
          disabled={!engagement || likeSaving}
          aria-pressed={engagement?.viewerLiked ?? false}
          title={t("like")}
        >
          <span className="share-engagement-action__icon">
            <HeartIcon className="h-7 w-7" />
          </span>
          <span className="share-engagement-action__label">{t("like")}</span>
          <span>{likeCount}</span>
        </button>
        <button
          type="button"
          ref={commentsButtonRef}
          className={`share-engagement-action ${commentsOpen ? "share-engagement-action--selected" : ""}`}
          onClick={() => setCommentsOpen((open) => !open)}
          aria-expanded={commentsOpen}
          title={t("commentsLabel")}
        >
          <span className="share-engagement-action__icon">
            <ChatBubbleIcon className="h-7 w-7" />
          </span>
          <span className="share-engagement-action__label">
            {t("commentsLabel")}
          </span>
          <span>{commentCount}</span>
        </button>
        <button
          type="button"
          className="share-engagement-action"
          onClick={shareCurrentPage}
          title={t("share")}
        >
          <span className="share-engagement-action__icon">
            <ShareIcon className="h-7 w-7" />
          </span>
          <span className="share-engagement-action__label">{t("share")}</span>
        </button>
        <button
          type="button"
          className="share-engagement-action"
          onClick={() => setConfirmingReport(true)}
          disabled={reporting}
          title={t("report")}
        >
          <span className="share-engagement-action__icon">
            <svg
              className="h-7 w-7"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
              <line x1="4" y1="22" x2="4" y2="15" />
            </svg>
          </span>
          <span className="share-engagement-action__label">{t("report")}</span>
        </button>
      </div>

      {confirmingReport && (
        <div role="group" aria-label={t("report")} className="rounded-xl border border-line bg-paper-deep p-3 text-sm">
          <p>{t("reportConfirm")}</p>
          <div className="mt-2 flex gap-3">
            <button type="button" onClick={reportContent} className="font-bold text-[#9d3328]">{t("report")}</button>
            <button type="button" onClick={() => setConfirmingReport(false)}>{t("cancel")}</button>
          </div>
        </div>
      )}

      {commentsOpen && (
        <button
          type="button"
          className="share-comment-backdrop"
          onClick={() => setCommentsOpen(false)}
          aria-label={t("closeComments")}
        />
      )}

      <section
        ref={commentsDrawerRef}
        className={`share-comment-drawer ${commentsOpen ? "share-comment-drawer--open" : ""}`}
        aria-label={t("commentsLabel")}
        aria-hidden={!commentsOpen}
        role="dialog"
        aria-modal={commentsOpen}
      >
        <span className="share-comment-drawer__handle" aria-hidden="true" />
        <div className="share-comment-drawer__header">
          <div className="share-comment-drawer__title">
            <h2>{t("commentsLabel")}</h2>
            <strong>{commentCount}</strong>
          </div>
          <button
            type="button"
            ref={closeCommentsRef}
            className="share-comment-drawer__close"
            onClick={() => setCommentsOpen(false)}
            aria-label={t("closeComments")}
          >
            ×
          </button>
        </div>

        <div className="share-comment-list">
          {comments.length === 0 && !loading ? (
            <p className="share-comment-list__empty">{t("noComments")}</p>
          ) : (
            comments.map((comment) => {
              const authorName = localizedCommentAuthor(
                comment.displayName,
                t("anonymousPlaceholder"),
              );
              return (
              <article key={comment.id} className="share-comment">
                <span className="share-comment__avatar" aria-hidden="true">
                  {authorName === comment.displayName
                    ? getCommentAvatarLabel(comment.displayName, t("anonymousInitial"))
                    : t("anonymousInitial")}
                </span>
                <div className="share-comment__content">
                  <div className="share-comment__heading">
                    <strong>{authorName}</strong>
                    <time dateTime={comment.createdAt}>
                      {format.dateTime(new Date(comment.createdAt), {
                        month: "numeric",
                        day: "numeric",
                      })}
                    </time>
                  </div>
                  <p>{comment.body}</p>
                  {engagement?.canModerate && (
                    <button
                      type="button"
                      className="share-comment__delete"
                      onClick={() => setConfirmingCommentId(comment.id)}
                      disabled={deletingCommentId !== null}
                      aria-label={t("deleteCommentAria", {
                        name: authorName,
                      })}
                    >
                      {deletingCommentId === comment.id
                        ? t("deletingComment")
                        : t("deleteComment")}
                    </button>
                  )}
                  {confirmingCommentId === comment.id && (
                    <div role="group" aria-label={t("deleteComment")} className="mt-2 rounded-xl border border-line bg-paper-deep p-3 text-sm">
                      <p>{t("deleteCommentConfirm")}</p>
                      <div className="mt-2 flex gap-3">
                        <button type="button" onClick={() => deleteComment(comment.id)} disabled={deletingCommentId !== null} className="font-bold text-[#9d3328]">{t("deleteComment")}</button>
                        <button type="button" onClick={() => setConfirmingCommentId(null)}>{t("cancel")}</button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
              );
            })
          )}
        </div>

        <form className="share-comment-form" onSubmit={submitComment}>
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={MAX_COMMENT_DISPLAY_NAME_LENGTH}
            placeholder={t("anonymousPlaceholder")}
            aria-label={t("nameLabel")}
          />
          <div className="share-comment-form__composer">
            <textarea
              value={commentBody}
              onChange={(event) => setCommentBody(event.target.value)}
              maxLength={MAX_COMMENT_BODY_LENGTH}
              rows={2}
              placeholder={t("commentPlaceholder")}
              aria-label={t("commentInputLabel")}
            />
            <button
              type="submit"
              disabled={commentSaving || !commentBody.trim()}
            >
              {commentSaving ? t("submitting") : t("submit")}
            </button>
          </div>
          <span className="share-comment-form__counter">
            {commentBody.length} / {MAX_COMMENT_BODY_LENGTH}
          </span>
          <span className="share-comment-form__note">
            {t("moderationNote")}
          </span>
          <span className="share-comment-form__note">
            {t.rich("termsNote", {
              termsLink: (chunks) => (
                <a
                  href={localizedPathname("/legal/terms", locale)}
                  className="underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {chunks}
                </a>
              ),
            })}
          </span>
        </form>
      </section>

      {loading && (
        <p className="share-engagement-status">
          <SpinnerIcon className="h-4 w-4 animate-spin-slow" />
          {t("loadingReactions")}
        </p>
      )}
      {message && (
        <p className="share-engagement-message" role="status">
          {message}
        </p>
      )}
    </aside>
  );
}
