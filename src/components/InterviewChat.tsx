"use client";

import { useState, useRef, useEffect } from "react";
import { useTranslations } from "next-intl";
import {
  INTERVIEW_MIN_TURNS,
  INTERVIEW_RECOMMENDED_TURNS,
  INTERVIEW_MAX_TURNS,
} from "@/lib/constants";
import type { TurnData } from "@/types";

interface Props {
  interviewId: string;
  initialTurns: TurnData[];
  initialStatus: string;
}

async function readApiResponse(
  response: Response,
  t: (key: "errors.notFound") => string,
  tCommon: (key: "errors.networkRetry") => string
): Promise<{
  success: boolean;
  error?: string;
  data?: {
    userTurn?: TurnData;
    assistantTurn?: TurnData | null;
    isComplete?: boolean;
  };
}> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return response.json();
  }

  return {
    success: false,
    error: response.status === 404 ? t("errors.notFound") : tCommon("errors.networkRetry"),
  };
}

export default function InterviewChat({ interviewId, initialTurns, initialStatus }: Props) {
  const t = useTranslations("interview");
  const tCommon = useTranslations("common");
  const [turns, setTurns] = useState<TurnData[]>(initialTurns);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [isComplete, setIsComplete] = useState(initialStatus === "completed");
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);

  // Scroll only the thread container — scrolling the window here made the
  // sticky header float mid-viewport while smooth-scroll was in flight.
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread) return;
    thread.scrollTo({ top: thread.scrollHeight, behavior: "smooth" });
  }, [turns, sending]);

  const handleSend = async () => {
    if (!input.trim() || sending) return;
    setError(null);
    setSending(true);

    try {
      const res = await fetch(`/api/interviews/${interviewId}/turns`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: input.trim() }),
      });

      const json = await readApiResponse(res, t, tCommon);
      if (!json.success) {
        setError(json.error || t("errors.sendFailed"));
        setSending(false);
        return;
      }

      if (!json.data?.userTurn) {
        setError(t("errors.sendFailed"));
        setSending(false);
        return;
      }

      const { userTurn, assistantTurn, isComplete: done } = json.data;

      setTurns((prev) => {
        const next = [...prev, userTurn];
        if (assistantTurn) next.push(assistantTurn);
        return next;
      });
      setInput("");
      setIsComplete(Boolean(done));
    } catch {
      setError(tCommon("errors.networkRetry"));
    } finally {
      setSending(false);
    }
  };

  const handleManualComplete = async () => {
    setShowConfirm(false);
    setSending(true);
    setError(null);

    try {
      const res = await fetch(`/api/interviews/${interviewId}`, {
        method: "PATCH",
        credentials: "same-origin",
      });

      const json = await readApiResponse(res, t, tCommon);
      if (!json.success) {
        setError(json.error || t("errors.completeFailed"));
        setSending(false);
        return;
      }

      setIsComplete(true);
    } catch {
      setError(t("errors.networkShort"));
    } finally {
      setSending(false);
    }
  };

  const answerCount = turns.filter((t) => t.role === "user").length;
  const canComplete = answerCount >= INTERVIEW_MIN_TURNS;
  const inExtraRound = answerCount >= INTERVIEW_RECOMMENDED_TURNS;
  const remaining = Math.max(0, INTERVIEW_RECOMMENDED_TURNS - answerCount);

  return (
    <div className="interview-chat-card">
      <div
        className="interview-progress"
        aria-label={t("progress.label", {
          answered: Math.min(answerCount, INTERVIEW_RECOMMENDED_TURNS),
          total: INTERVIEW_RECOMMENDED_TURNS,
        })}
      >
        <span>{t("progress.question")}</span>
        <div className="interview-progress__track" aria-hidden>
          {Array.from({ length: INTERVIEW_RECOMMENDED_TURNS }).map((_, i) => (
            <div
              key={i}
              className={`interview-progress__step ${
                i < answerCount ? "interview-progress__step--done" : ""
              }`}
            />
          ))}
        </div>
        <strong>
          {Math.min(answerCount, INTERVIEW_RECOMMENDED_TURNS)}/{INTERVIEW_RECOMMENDED_TURNS}
        </strong>
      </div>
      {!isComplete && (
        <p className="interview-progress-hint">
          {inExtraRound
            ? t("hint.extra", {
                recommended: INTERVIEW_RECOMMENDED_TURNS,
                max: INTERVIEW_MAX_TURNS,
              })
            : t("hint.remaining", {
                recommended: INTERVIEW_RECOMMENDED_TURNS,
                remaining,
              })}
        </p>
      )}

      <div className="interview-thread" ref={threadRef}>
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`interview-message ${
              turn.role === "user" ? "interview-message--user" : "interview-message--assistant"
            }`}
          >
            {turn.role === "assistant" && (
              <div className="interview-avatar interview-avatar--assistant" aria-hidden>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
                </svg>
              </div>
            )}
            <div className={`interview-bubble interview-bubble--${turn.role}`}>
              <p>{turn.content}</p>
            </div>
            {turn.role === "user" && (
              <div className="interview-avatar interview-avatar--user" aria-hidden>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
                </svg>
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="interview-message interview-message--assistant">
            <div className="interview-avatar interview-avatar--assistant" aria-hidden>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
              </svg>
            </div>
            <div className="interview-bubble interview-bubble--assistant">
              <p className="interview-thinking">
                {t("thinking")}
                <span>
                  {[0, 1, 2].map((i) => (
                    <i key={i} style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </span>
              </p>
            </div>
          </div>
        )}

      </div>

      {/* Error */}
      {error && (
        <div className="interview-error" role="alert">
          {error}
        </div>
      )}

      {/* Confirm dialog */}
      {showConfirm && (
        <div className="interview-confirm">
          <p className="interview-confirm__title">
            {t("confirm.title")}
          </p>
          <p className="interview-confirm__body">
            {t("confirm.body", { count: answerCount })}
          </p>
          <div className="interview-confirm__actions">
            <button
              onClick={handleManualComplete}
              className="interview-button interview-button--primary"
            >
              {t("confirm.makeBook")}
            </button>
            <button
              onClick={() => setShowConfirm(false)}
              className="interview-button interview-button--ghost"
            >
              {t("confirm.keepTalking")}
            </button>
          </div>
        </div>
      )}

      {/* Input or Complete */}
      {isComplete ? (
        <div className="interview-complete-card">
          <div className="interview-complete-card__seal" aria-hidden>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5V4.8A2.8 2.8 0 0 1 6.8 2H20v17H6.8A2.8 2.8 0 0 0 4 21.8" />
              <path d="M8 6h8" />
              <path d="M8 10h7" />
              <path d="M8 14h5" />
            </svg>
          </div>
          <p className="interview-complete-card__eyebrow">{t("complete.eyebrow")}</p>
          <h2>{t("complete.title")}</h2>
          <p className="interview-complete-card__body">
            {t("complete.body")}
          </p>
          <a
            href={`/style-select/${interviewId}`}
            className="interview-button interview-button--primary"
          >
            {t("complete.cta")}
          </a>
        </div>
      ) : (
        <div className="interview-input-area">
          {/* Manual complete button */}
          {canComplete && !showConfirm && (
            <button
              onClick={() => setShowConfirm(true)}
              className="interview-finish-link"
            >
              {t("finishNow")}
            </button>
          )}

          <div className="interview-composer">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // 日本語 IME の変換確定 Enter では送信しない（keyCode 229 は旧ブラウザ向け）
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={t("composer.placeholder")}
              rows={2}
              className="interview-composer__input"
              readOnly={sending}
            />
            <button
              onClick={handleSend}
              disabled={sending || !input.trim()}
              className="interview-composer__send"
              aria-label={t("composer.sendLabel")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
