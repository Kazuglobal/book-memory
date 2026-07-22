"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  getCheckoutSuccessPageStatus,
  getCheckoutSuccessProcessingMessage,
  type CheckoutSuccessPageStatus,
} from "@/lib/checkout";
import { safeSetLocalStorage } from "@/lib/browserStorage";
import GenerationBookStage from "@/components/GenerationBookStage";

type PageStatus = "checking" | "done" | CheckoutSuccessPageStatus;

function CheckoutSuccessContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const sessionId = searchParams.get("session_id");
  const isRegenerate = searchParams.get("regen") === "true";
  const [status, setStatus] = useState<PageStatus>("checking");
  const [pollAttempt, setPollAttempt] = useState(0);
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
          safeSetLocalStorage(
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
            setPollAttempt(attempts);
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
        setPollAttempt(attempts);
        if (attempts < maxAttempts) {
          setTimeout(poll, 2000);
        } else {
          setStatus("error");
        }
      }
    };

    poll();
  }, [sessionId, router]);

  const waitingProgress =
    status === "checking" ? 8 : Math.min(65, 18 + pollAttempt * 4);

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-5 py-10">
      {status === "checking" || status === "processing" ? (
        <GenerationBookStage
          phase="writing"
          progressPercent={waitingProgress}
          title={
            status === "checking"
              ? "決済を確認しています"
              : "お話を組み立てています"
          }
          description={
            status === "checking"
              ? "決済完了を確認したら、絵本の生成を開始します。"
              : processingMessage
          }
          estimatedRemainingLabel={
            status === "checking" ? "Stripeと照合中" : "まもなく生成画面へ移動します"
          }
        />
      ) : status === "done" ? (
        <GenerationBookStage
          phase="done"
          progressPercent={100}
          title="生成画面へ移動します"
          description="絵本の進捗を表示する画面を開いています。"
          estimatedRemainingLabel="リダイレクト中"
        />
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
      ) : status === "integrity_error" ? (
        <>
          <p className="text-lg font-bold text-center" style={{ color: "var(--color-candy, #f87171)" }}>
            決済は完了していますが、内容の確認が必要です。
          </p>
          <p className="text-sm text-center opacity-70">
            お手数ですが、サポートへお問い合わせください。<br />
            ご状況を確認のうえ、必要に応じて返金いたします。
          </p>
          <button
            onClick={() => router.push("/")}
            className="btn-primary"
          >
            トップに戻る
          </button>
        </>
      ) : (
        <>
          <div className="text-5xl">⏳</div>
          <p className="text-lg font-bold text-center" style={{ color: "var(--color-candy, #f87171)" }}>
            決済は完了しています。<br />
            絵本の準備に少し時間がかかっています。
          </p>
          <p className="text-sm text-center opacity-70">
            このまま少しお待ちいただくか、時間をおいて再読み込みしてください。<br />
            万一生成できなかった場合は自動的に返金されますので、ご安心ください。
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
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 py-10">
      <GenerationBookStage
        phase="writing"
        progressPercent={8}
        title="決済情報を確認しています"
        description="決済完了後、絵本の生成画面へ移動します。"
        estimatedRemainingLabel="読み込み中"
      />
    </div>
  );
}

export default function CheckoutSuccessClient() {
  return (
    <Suspense fallback={<CheckoutSuccessFallback />}>
      <CheckoutSuccessContent />
    </Suspense>
  );
}
