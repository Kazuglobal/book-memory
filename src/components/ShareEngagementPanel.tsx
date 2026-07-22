"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ChatBubbleIcon, HeartIcon, ShareIcon, SpinnerIcon } from "@/components/Icons";
import {
  MAX_COMMENT_BODY_LENGTH,
  MAX_COMMENT_DISPLAY_NAME_LENGTH,
} from "@/lib/validation";
import { safeGetLocalStorage, safeSetLocalStorage } from "@/lib/browserStorage";
import { getStoredDisplayName, storeDisplayName } from "@/lib/displayName";
import type { BookCommentData, BookEngagementData } from "@/types";

const VISITOR_ID_STORAGE_KEY = "ehon_engagement_visitor_id";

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

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("ja-JP", {
    month: "numeric",
    day: "numeric",
  });
}

function getCommentAvatarLabel(displayName: string): string {
  return displayName.trim().slice(0, 1).toUpperCase() || "匿";
}

export default function ShareEngagementPanel({ shareUuid }: { shareUuid: string }) {
  const [visitorId, setVisitorId] = useState<string | null>(null);
  const [engagement, setEngagement] = useState<BookEngagementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [likeSaving, setLikeSaving] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [commentSaving, setCommentSaving] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setVisitorId(getOrCreateVisitorId());
    const storedName = getStoredDisplayName();
    if (storedName) {
      setDisplayName(
        (current) =>
          current || storedName.slice(0, MAX_COMMENT_DISPLAY_NAME_LENGTH)
      );
    }
  }, []);

  const fetchEngagement = useCallback(async () => {
    if (!visitorId) return;

    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/share/${shareUuid}/engagement?visitorId=${encodeURIComponent(visitorId)}`
      );
      const json = await res.json();
      if (!json.success) {
        setMessage(json.error ?? "反応を読み込めませんでした");
        return;
      }
      setEngagement(json.data);
    } catch {
      setMessage("通信エラーが発生しました");
    } finally {
      setLoading(false);
    }
  }, [shareUuid, visitorId]);

  useEffect(() => {
    fetchEngagement();
  }, [fetchEngagement]);

  const comments = useMemo<BookCommentData[]>(
    () => engagement?.comments ?? [],
    [engagement]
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
      const json = await res.json();
      if (!json.success) {
        setEngagement(previous);
        setMessage(json.error ?? "いいねを更新できませんでした");
        return;
      }
      setEngagement((current) =>
        current
          ? {
              ...current,
              likeCount: json.data.likeCount,
              viewerLiked: json.data.viewerLiked,
            }
          : current
      );
    } catch {
      setEngagement(previous);
      setMessage("通信エラーが発生しました");
    } finally {
      setLikeSaving(false);
    }
  };

  const submitComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!visitorId || commentSaving) return;

    const body = commentBody.trim();
    if (!body) {
      setMessage("コメントを入力してください");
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
      const json = await res.json();
      if (!json.success) {
        setMessage(json.error ?? "コメントを送信できませんでした");
        return;
      }

      setEngagement((current) =>
        current
          ? {
              ...current,
              commentCount: json.data.commentCount,
              comments: [json.data.comment, ...current.comments].slice(0, 20),
            }
          : current
      );
      storeDisplayName(submittedDisplayName);
      setCommentBody("");
      setCommentsOpen(true);
      setMessage("コメントを追加しました");
    } catch {
      setMessage("通信エラーが発生しました");
    } finally {
      setCommentSaving(false);
    }
  };

  const likeCount = engagement?.likeCount ?? 0;
  const commentCount = engagement?.commentCount ?? 0;

  const shareCurrentPage = async () => {
    setMessage(null);
    const shareUrl = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: "おもいでえほん", url: shareUrl });
        return;
      }

      await navigator.clipboard?.writeText(shareUrl);
      setMessage("共有URLをコピーしました");
    } catch {
      setMessage("共有URLをコピーできませんでした");
    }
  };

  const [reporting, setReporting] = useState(false);
  const reportContent = async () => {
    if (reporting) return;
    if (!window.confirm("この絵本の内容を運営に通報しますか？")) return;
    setReporting(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/share/${shareUuid}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      setMessage(
        json.success
          ? json.data?.message ?? "ご報告ありがとうございます。"
          : json.error ?? "通報を送信できませんでした"
      );
    } catch {
      setMessage("通信エラーが発生しました");
    } finally {
      setReporting(false);
    }
  };

  return (
    <aside className="share-engagement-panel" aria-label="絵本への反応">
      <div className="share-engagement-actions">
        <button
          type="button"
          className={`share-engagement-action ${engagement?.viewerLiked ? "share-engagement-action--active" : ""}`}
          onClick={toggleLike}
          disabled={!engagement || likeSaving}
          aria-pressed={engagement?.viewerLiked ?? false}
          title="いいね"
        >
          <span className="share-engagement-action__icon">
            <HeartIcon className="h-7 w-7" />
          </span>
          <span className="share-engagement-action__label">いいね</span>
          <span>{likeCount}</span>
        </button>
        <button
          type="button"
          className={`share-engagement-action ${commentsOpen ? "share-engagement-action--selected" : ""}`}
          onClick={() => setCommentsOpen((open) => !open)}
          aria-expanded={commentsOpen}
          title="コメント"
        >
          <span className="share-engagement-action__icon">
            <ChatBubbleIcon className="h-7 w-7" />
          </span>
          <span className="share-engagement-action__label">コメント</span>
          <span>{commentCount}</span>
        </button>
        <button
          type="button"
          className="share-engagement-action"
          onClick={shareCurrentPage}
          title="共有"
        >
          <span className="share-engagement-action__icon">
            <ShareIcon className="h-7 w-7" />
          </span>
          <span className="share-engagement-action__label">共有</span>
          <span>Share</span>
        </button>
        <button
          type="button"
          className="share-engagement-action"
          onClick={reportContent}
          disabled={reporting}
          title="通報"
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
          <span className="share-engagement-action__label">通報</span>
          <span>Report</span>
        </button>
      </div>

      <section
        className={`share-comment-drawer ${commentsOpen ? "share-comment-drawer--open" : ""}`}
        aria-label="コメント"
        aria-hidden={!commentsOpen}
      >
        <span className="share-comment-drawer__handle" aria-hidden="true" />
        <div className="share-comment-drawer__header">
          <div className="share-comment-drawer__title">
            <h2>Comments</h2>
            <strong>{commentCount}</strong>
          </div>
          <button
            type="button"
            className="share-comment-drawer__close"
            onClick={() => setCommentsOpen(false)}
            aria-label="コメントを閉じる"
          >
            ×
          </button>
        </div>

        <div className="share-comment-list">
          {comments.length === 0 && !loading ? (
            <p className="share-comment-list__empty">まだコメントはありません</p>
          ) : (
            comments.map((comment) => (
              <article key={comment.id} className="share-comment">
                <span className="share-comment__avatar" aria-hidden="true">
                  {getCommentAvatarLabel(comment.displayName)}
                </span>
                <div className="share-comment__content">
                  <div className="share-comment__heading">
                    <strong>{comment.displayName}</strong>
                    <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
                  </div>
                  <p>{comment.body}</p>
                  <div className="share-comment__meta" aria-hidden="true">
                    <span>♡</span>
                    <span>Reply</span>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>

        <form className="share-comment-form" onSubmit={submitComment}>
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={MAX_COMMENT_DISPLAY_NAME_LENGTH}
            placeholder="匿名"
            aria-label="名前"
          />
          <div className="share-comment-form__composer">
            <textarea
              value={commentBody}
              onChange={(event) => setCommentBody(event.target.value)}
              maxLength={MAX_COMMENT_BODY_LENGTH}
              rows={2}
              placeholder="絵本への感想を書く"
              aria-label="コメント"
            />
            <button type="submit" disabled={commentSaving || !commentBody.trim()}>
              {commentSaving ? "確認中" : "送信"}
            </button>
          </div>
          <span className="share-comment-form__counter">
            {commentBody.length} / {MAX_COMMENT_BODY_LENGTH}
          </span>
          <span className="share-comment-form__note">
            コメントは公開されます。投稿前に外部AI（Google Gemini）による内容チェックが行われます。
          </span>
        </form>
      </section>

      {loading && (
        <p className="share-engagement-status">
          <SpinnerIcon className="h-4 w-4 animate-spin-slow" />
          反応を読み込み中
        </p>
      )}
      {message && <p className="share-engagement-message">{message}</p>}
    </aside>
  );
}
