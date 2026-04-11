"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  getCheckoutSuccessPageStatus,
  getCheckoutSuccessProcessingMessage,
  type CheckoutSuccessPageStatus,
} from "@/lib/checkout";

type PageStatus = "checking" | "done" | CheckoutSuccessPageStatus;

function CheckoutSuccessContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const sessionId = searchParams.get("session_id");
  const isRegenerate = searchParams.get("regen") === "true";
  const [status, setStatus] = useState<PageStatus>("checking");
  const processingMessage = getCheckoutSuccessProcessingMessage(isRegenerate);

  useEffect(() => {
    if (!sessionId) {
      setStatus("error");
      return;
    }

    let attempts = 0;
    const maxAttempts = 30;

    const poll = async () => {
      try {
        const res = await fetch(`/api/checkout/verify?session_id=${sessionId}`);
        const json = await res.json();

        if (json.success && json.data.status === "paid" && json.data.bookId) {
          localStorage.setItem(
            `ehon_book_${json.data.bookId}`,
            JSON.stringify({ bookId: json.data.bookId, ts: Date.now() })
          );
          setStatus("done");
          router.push(`/generate/${json.data.bookId}`);
          return;
        }

        if (json.success) {
          const nextStatus = getCheckoutSuccessPageStatus(json.data.status);

          if (nextStatus === "processing") {
            setStatus("processing");
            attempts++;
            if (attempts < maxAttempts) {
              setTimeout(poll, 2000);
            } else {
              setStatus("error");
            }
            return;
          }

          setStatus(nextStatus);
          return;
        }

        setStatus("error");
      } catch {
        attempts++;
        if (attempts < maxAttempts) {
          setTimeout(poll, 2000);
        } else {
          setStatus("error");
        }
      }
    };

    poll();
  }, [sessionId, router]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
      {status === "checking" || status === "processing" ? (
        <>
          <div className="text-5xl animate-bounce-gentle">🎨</div>
          <p className="text-lg font-bold text-mint text-center whitespace-pre-line">
            {processingMessage}
          </p>
          <div className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="w-3 h-3 rounded-full bg-mint/60 animate-bounce"
                style={{ animationDelay: `${i * 0.15}s` }}
              />
            ))}
          </div>
        </>
      ) : status === "done" ? (
        <>
          <div className="text-5xl">✨</div>
          <p className="text-lg font-bold text-mint">リダイレクト中...</p>
        </>
      ) : status === "refunded" ? (
        <>
          <div className="text-5xl">💸</div>
          <p className="text-lg font-bold text-center" style={{ color: "var(--color-candy, #f87171)" }}>
            決済は処理されましたが、絵本の生成に失敗したため<br />
            自動的に返金されました。
          </p>
          <p className="text-sm text-center opacity-70">
            返金はカード会社の処理により数日かかる場合があります。<br />
            お手数ですが、最初からやり直してください。
          </p>
          <button
            onClick={() => router.push("/")}
            className="btn-primary"
          >
            トップに戻る
          </button>
        </>
      ) : status === "generation_failed" ? (
        <>
          <div className="text-5xl">⚠️</div>
          <p className="text-lg font-bold text-center" style={{ color: "var(--color-candy, #f87171)" }}>
            絵本の生成に失敗しました。<br />
            返金状況を確認しています。
          </p>
          <p className="text-sm text-center opacity-70">
            しばらく待っても表示が変わらない場合は、時間を置いてから確認するか<br />
            サポートへお問い合わせください。
          </p>
          <button
            onClick={() => window.location.reload()}
            className="btn-primary"
          >
            もう一度確認する
          </button>
        </>
      ) : (
        <>
          <div className="text-5xl">😢</div>
          <p className="text-lg font-bold text-candy text-center">
            エラーが発生しました。<br />
            しばらく待ってからページを再読み込みしてください。
          </p>
          <button
            onClick={() => window.location.reload()}
            className="btn-primary"
          >
            再読み込み
          </button>
        </>
      )}
    </div>
  );
}

function CheckoutSuccessFallback() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
      <div className="text-5xl animate-bounce-gentle">🎨</div>
      <p className="text-lg font-bold text-mint text-center">
        決済情報を確認しています...
      </p>
    </div>
  );
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={<CheckoutSuccessFallback />}>
      <CheckoutSuccessContent />
    </Suspense>
  );
}
