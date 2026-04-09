"use client";

import { useState, useRef, useEffect } from "react";
import { INTERVIEW_MIN_TURNS, INTERVIEW_MAX_TURNS } from "@/lib/constants";
import type { TurnData } from "@/types";

interface Props {
  interviewId: string;
  initialTurns: TurnData[];
  initialStatus: string;
}

const PROGRESS_COLORS = [
  "bg-candy",
  "bg-sunshine",
  "bg-mint",
  "bg-sky",
  "bg-lavender",
  "bg-coral",
  "bg-candy",
  "bg-sunshine",
  "bg-mint",
  "bg-sky",
];

export default function InterviewChat({ interviewId, initialTurns, initialStatus }: Props) {
  const [turns, setTurns] = useState<TurnData[]>(initialTurns);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [isComplete, setIsComplete] = useState(initialStatus === "completed");
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns]);

  const handleSend = async () => {
    if (!input.trim() || sending) return;
    setError(null);
    setSending(true);

    try {
      const res = await fetch(`/api/interviews/${interviewId}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: input.trim() }),
      });

      const json = await res.json();
      if (!json.success) {
        setError(json.error || "送信に失敗しました");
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
      setIsComplete(done);
    } catch {
      setError("通信エラーが発生しました。もう一度お試しください。");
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
      });

      const json = await res.json();
      if (!json.success) {
        setError(json.error || "完了処理に失敗しました");
        setSending(false);
        return;
      }

      setIsComplete(true);
    } catch {
      setError("通信エラーが発生しました。");
    } finally {
      setSending(false);
    }
  };

  const answerCount = turns.filter((t) => t.role === "user").length;
  const canComplete = answerCount >= INTERVIEW_MIN_TURNS;

  return (
    <div className="flex flex-col gap-4">
      {/* Progress */}
      <div className="flex items-center gap-2 text-sm text-charcoal-light">
        <span className="font-bold">質問</span>
        <div className="flex gap-1.5">
          {Array.from({ length: INTERVIEW_MAX_TURNS }).map((_, i) => (
            <div
              key={i}
              className={`w-6 h-3 rounded-full transition-all duration-300 ${
                i < answerCount
                  ? PROGRESS_COLORS[i]
                  : "bg-charcoal/10"
              }`}
            />
          ))}
        </div>
        <span className="font-bold text-lavender">{answerCount}/{INTERVIEW_MAX_TURNS}</span>
      </div>

      {/* Chat messages */}
      <div className="flex flex-col gap-4 min-h-[300px]">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`flex items-end gap-2 ${turn.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {turn.role === "assistant" && (
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-mint to-sky flex items-center justify-center shadow-sm">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
                </svg>
              </div>
            )}
            <div className={turn.role === "assistant" ? "bubble-assistant" : "bubble-user"}>
              <p className="text-base leading-relaxed">{turn.content}</p>
            </div>
            {turn.role === "user" && (
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-candy to-lavender flex items-center justify-center shadow-sm">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
                </svg>
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="flex items-end gap-2 justify-start">
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-mint to-sky flex items-center justify-center shadow-sm">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
              </svg>
            </div>
            <div className="bubble-assistant">
              <p className="text-base text-charcoal-light flex items-center gap-1">
                考えています
                <span className="flex gap-0.5 ml-1">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="w-1.5 h-1.5 rounded-full bg-mint/60 animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </span>
              </p>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Error */}
      {error && (
        <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-base border border-candy/20">
          {error}
        </div>
      )}

      {/* Confirm dialog */}
      {showConfirm && (
        <div className="bg-sunshine/10 border border-sunshine/30 rounded-2xl p-4 flex flex-col gap-3">
          <p className="text-base font-bold text-charcoal">
            ここまでの回答で絵本を作りますか？
          </p>
          <p className="text-sm text-charcoal-light">
            回答数: {answerCount}問（追加で質問を受けることもできます）
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleManualComplete}
              className="btn-primary text-base"
            >
              絵本にする
            </button>
            <button
              onClick={() => setShowConfirm(false)}
              className="px-4 py-2 rounded-xl text-base text-charcoal-light hover:bg-charcoal/5 transition-colors"
            >
              もう少し話す
            </button>
          </div>
        </div>
      )}

      {/* Input or Complete */}
      {isComplete ? (
        <div className="flex flex-col items-center gap-4 py-8 bg-gradient-to-b from-mint/10 to-sky/5 rounded-3xl border border-mint/20">
          <div className="text-5xl animate-bounce-gentle">🎉</div>
          <p className="text-lg font-bold text-mint text-center">
            いい話が聞けたよ！<br />
            絵本にしよう！
          </p>
          <a
            href={`/style-select/${interviewId}`}
            className="btn-primary"
          >
            絵本のスタイルを選ぶ →
          </a>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Manual complete button */}
          {canComplete && !showConfirm && (
            <button
              onClick={() => setShowConfirm(true)}
              className="self-center px-4 py-2 rounded-xl text-sm text-lavender border border-lavender/30 hover:bg-lavender/5 transition-colors"
            >
              このへんで絵本にする
            </button>
          )}

          <div className="flex gap-2 items-end p-3 bg-white rounded-2xl border-2 border-sky/20 focus-within:border-lavender/50 focus-within:shadow-[0_0_0_3px_rgba(185,131,255,0.1)] transition-all">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="ここに答えを入力してください..."
              rows={2}
              className="flex-1 px-2 py-1 text-base bg-transparent focus:outline-none resize-none text-charcoal placeholder:text-charcoal-light/50"
              disabled={sending}
            />
            <button
              onClick={handleSend}
              disabled={sending || !input.trim()}
              className="flex-shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-candy to-lavender text-white flex items-center justify-center shadow-sm disabled:opacity-40 disabled:cursor-not-allowed hover:scale-105 active:scale-95 transition-transform"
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
