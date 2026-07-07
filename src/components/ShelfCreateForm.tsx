"use client";

import { useEffect, useMemo, useState } from "react";
import { toDataURL } from "qrcode";
import { copyTextToClipboard } from "@/lib/clipboard";
import { buildShelfInviteMessage } from "@/lib/shelfMessages";
import ShelfMessageCopyCard from "@/components/ShelfMessageCopyCard";

type CreatedShelf = {
  id: string;
  name: string;
  eventDate: string | null;
  answerDeadline: string | null;
  description: string | null;
  joinToken: string;
  shareUuid: string;
  createdAt: string;
};

const MAX_DESCRIPTION_LENGTH = 500;

function CopyButton({ value }: { value: string }) {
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
      <button type="button" onClick={handleCopy} className="btn-secondary text-sm px-4 py-2">
        {copied ? "コピー済み" : "コピー"}
      </button>
      {copyFailed ? (
        <p className="text-xs text-shu" role="status">
          コピーできませんでした。URL欄から手動でコピーしてください。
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
  const [qrCodeUrl, setQrCodeUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    setQrCodeUrl("");
    setError(null);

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
        if (isCurrent) setError("QRコードを作成できませんでした。");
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
            <img src={qrCodeUrl} alt={`${label}のQRコード`} className="h-full w-full" />
          ) : (
            <span className="text-center text-xs text-charcoal-light">
              {error ?? "QRコードを作成中..."}
            </span>
          )}
        </div>
        <div className="space-y-1">
          <p className="text-sm font-bold text-charcoal">{label}のQRコード</p>
          <p className="text-xs leading-relaxed text-charcoal-light">
            印刷物や案内メッセージに添付できます。
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleDownload}
        disabled={!qrCodeUrl}
        className="btn-secondary px-4 py-2 text-sm disabled:opacity-50"
      >
        PNGをダウンロード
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
  return (
    <div className="space-y-3">
      <p className="text-sm font-bold text-charcoal">{label}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          readOnly
          value={value}
          className="flex-1 rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
        />
        <CopyButton value={value} />
      </div>
      <p className="text-xs text-charcoal-light">{description}</p>
      <QrCodeDownload label={label} fileName={fileName} value={value} />
    </div>
  );
}

export default function ShelfCreateForm() {
  const [name, setName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [answerDeadline, setAnswerDeadline] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdShelf, setCreatedShelf] = useState<CreatedShelf | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const joinUrl = useMemo(
    () => (createdShelf ? `${origin}/join/${createdShelf.joinToken}` : ""),
    [createdShelf, origin]
  );
  const shareUrl = useMemo(
    () => (createdShelf ? `${origin}/shelf/${createdShelf.shareUuid}` : ""),
    [createdShelf, origin]
  );

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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
        }),
      });
      const json = await response.json();

      if (!json.success) {
        setError(json.error || "本棚の作成に失敗しました");
        return;
      }

      setCreatedShelf(json.data.shelf as CreatedShelf);
    } catch {
      setError("通信エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  if (createdShelf) {
    return (
      <div className="flex flex-col gap-6 animate-fade-up">
        <div className="rounded-3xl border border-line bg-paper-card shadow-book p-6 sm:p-8 flex flex-col gap-6">
          <div className="text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-leaf-soft text-mint-dark mb-3">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
            <p className="text-xs font-bold text-ink-3">本棚ができました</p>
            <h2 className="app-display text-2xl text-ink mt-1">{createdShelf.name}</h2>
            <p className="text-sm text-ink-2 mt-3 max-w-md mx-auto leading-relaxed">
              あとは<strong className="text-ink">参加URL</strong>を仲間に配るだけ。それぞれがインタビューに答えると、絵本がこの本棚に集まっていきます。
            </p>
          </div>

          <ShelfMessageCopyCard
            title="LINEにそのまま貼れる招待メッセージ"
            description="LINEグループやメールにそのまま貼り付けて配れます。文面は自由に編集してください。"
            message={buildShelfInviteMessage({
              shelfName: createdShelf.name,
              eventDate: createdShelf.eventDate,
              answerDeadline: createdShelf.answerDeadline,
              joinUrl,
              shareUrl,
            })}
            copyLabel="招待メッセージをコピー"
          />

          <UrlShareBlock
            label="参加URL（仲間に配る）"
            value={joinUrl}
            fileName={`${createdShelf.name}-参加URL-QRコード`}
            description="受け取った人は名前を入れてインタビューに答えるだけ。完成した絵本が自動でこの本棚に並びます。"
          />

          <UrlShareBlock
            label="閲覧URL（読む専用）"
            value={shareUrl}
            fileName={`${createdShelf.name}-閲覧URL-QRコード`}
            description="完成した絵本を一覧で読むための公開ページです。当日の会場で開くのにも便利です。"
          />

          <div className="flex flex-col items-center gap-2 border-t border-line pt-6">
            <a href={`/shelf/${createdShelf.shareUuid}`} className="btn-primary">
              できあがった本棚を見る
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
              </svg>
            </a>
            <p className="text-xs text-ink-3">この本棚の管理は、いまお使いのブラウザから行えます。</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleCreate} className="bg-paper-card rounded-3xl border border-line shadow-book p-6 sm:p-8 flex flex-col gap-4">
        <div className="space-y-1">
          <label htmlFor="shelf-name" className="text-sm font-bold text-ink">
            本棚名
          </label>
          <p className="text-sm text-ink-3">
            例: 2026年卒 同期会、家族旅行メモリーズ
          </p>
        </div>
        <input
          id="shelf-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="本棚の名前を入力"
          className="px-4 py-3 rounded-xl border border-ink/15 bg-white focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-soft transition-shadow"
        />
        <div className="space-y-1">
          <label htmlFor="shelf-event-date" className="text-sm font-bold text-ink">
            開催日（任意）
          </label>
          <p className="text-sm text-ink-3">
            設定すると本棚に「同窓会まであと◯日」のカウントダウンが表示されます。
          </p>
          <input
            id="shelf-event-date"
            type="date"
            value={eventDate}
            onChange={(event) => setEventDate(event.target.value)}
            className="px-4 py-3 rounded-xl border border-ink/15 bg-white focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-soft transition-shadow"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="shelf-answer-deadline" className="text-sm font-bold text-ink">
            回答締切（任意）
          </label>
          <p className="text-sm text-ink-3">
            設定すると招待・リマインドの文面に締切が入り、参加ページにも表示されます。開催日の数日前がおすすめです。
          </p>
          <input
            id="shelf-answer-deadline"
            type="date"
            value={answerDeadline}
            onChange={(event) => setAnswerDeadline(event.target.value)}
            className="px-4 py-3 rounded-xl border border-ink/15 bg-white focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-soft transition-shadow"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="shelf-description" className="text-sm font-bold text-ink">
            幹事からのメッセージ（任意）
          </label>
          <p className="text-sm text-ink-3">
            例: 当日までにみんなの絵本を読んでおいてね。会場は◯◯ホテルです。
          </p>
          <textarea
            id="shelf-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={MAX_DESCRIPTION_LENGTH}
            rows={3}
            placeholder="本棚を見た人に伝えたいことを入力"
            className="w-full px-4 py-3 rounded-xl border border-ink/15 bg-white focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-soft transition-shadow"
          />
        </div>
        <p className="rounded-xl border border-line bg-paper-deep px-4 py-3 text-xs leading-relaxed text-ink-2">
          入力された参加者の回答は、質問・本文・画像を生成するために外部AIサービスで処理されます。
          健康情報、金融情報、本人確認書類などの機微情報は入力しないでください。
        </p>
        {error && (
          <div className="bg-[#fff1ee] text-[#9d3328] px-4 py-3 rounded-xl text-sm border border-[#c0392b]/20">
            {error}
          </div>
        )}
        <button type="submit" disabled={loading || !name.trim()} className="btn-primary disabled:opacity-50 self-start">
          {loading ? "本棚を準備しています..." : "本棚をつくる（無料）"}
        </button>
      </form>
    </div>
  );
}
