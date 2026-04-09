"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";

function CheckoutSuccessContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const sessionId = searchParams.get("session_id");
  const [status, setStatus] = useState<"checking" | "processing" | "done" | "error">("checking");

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
          // Save bookId to localStorage for recovery
          localStorage.setItem(
            `ehon_book_${json.data.bookId}`,
            JSON.stringify({ bookId: json.data.bookId, ts: Date.now() })
          );
          setStatus("done");
          router.push(`/generate/${json.data.bookId}`);
          return;
        }

        if (json.success && (json.data.status === "processing" || json.data.status === "pending")) {
          setStatus("processing");
          attempts++;
          if (attempts < maxAttempts) {
            setTimeout(poll, 2000);
          } else {
            setStatus("error");
          }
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
          <p className="text-lg font-bold text-mint text-center">
            決済が完了しました！<br />
            絵本を準備しています...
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
