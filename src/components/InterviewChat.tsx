"use client";

import { useState, useRef, useEffect } from "react";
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
];

export default function InterviewChat({ interviewId, initialTurns, initialStatus }: Props) {
  const [turns, setTurns] = useState<TurnData[]>(initialTurns);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [isComplete, setIsComplete] = useState(initialStatus === "completed");
  const [error, setError] = useState<string | null>(null);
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

  const questionCount = turns.filter((t) => t.role === "assistant").length;
  const answerCount = turns.filter((t) => t.role === "user").length;

  return (
    <div className="flex flex-col gap-4">
      {/* Progress */}
      <div className="flex items-center gap-2 text-sm text-charcoal-light">
        <span className="font-bold">質問</span>
        <div className="flex gap-1.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className={`w-8 h-3 rounded-full transition-all duration-300 ${
                i < answerCount
                  ? PROGRESS_COLORS[i]
                  : i < questionCount
                  ? `${PROGRESS_COLORS[i]} opacity-30`
                  : "bg-charcoal/10"
              }`}
            />
          ))}
        </div>
        <span className="font-bold text-lavender">{answerCount}/5</span>
      </div>

      {/* Chat messages */}
      <div className="flex flex-col gap-3 min-h-[300px]">
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`flex ${turn.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div className={turn.role === "assistant" ? "bubble-assistant" : "bubble-user"}>
              <p className="text-lg leading-relaxed">{turn.content}</p>
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="bubble-assistant">
              <p className="text-lg text-charcoal-light">
                考えています<span className="loading-dots" />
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

      {/* Input or Complete */}
      {isComplete ? (
        <div className="flex flex-col items-center gap-4 py-6">
          <div className="text-4xl animate-bounce-gentle">🎉</div>
          <p className="text-xl font-bold text-mint text-center">
            ありがとうございました！<br />
            すてきなお話が聞けました。
          </p>
          <a
            href={`/style-select/${interviewId}`}
            className="btn-primary text-xl"
          >
            絵本のスタイルを選ぶ
          </a>
        </div>
      ) : (
        <div className="flex gap-3">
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
            className="flex-1 min-h-[80px] px-5 py-4 text-lg border-2 border-sky/30 rounded-2xl
              bg-white focus:outline-none focus:border-lavender focus:shadow-[0_0_0_3px_rgba(185,131,255,0.15)] resize-none transition-all"
            disabled={sending}
          />
          <button
            onClick={handleSend}
            disabled={sending || !input.trim()}
            className="btn-primary self-end disabled:opacity-50 disabled:cursor-not-allowed"
          >
            送信
          </button>
        </div>
      )}
    </div>
  );
}
