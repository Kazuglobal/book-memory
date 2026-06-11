"use client";

import { useEffect, useMemo, useState } from "react";
import { toDataURL } from "qrcode";

type CreatedShelf = {
  id: string;
  name: string;
  eventDate: string | null;
  description: string | null;
  joinToken: string;
  shareUuid: string;
  createdAt: string;
};

const MAX_DESCRIPTION_LENGTH = 500;

async function copyTextToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Browser permissions can deny clipboard writes even on user click.
  }

  const textArea = document.createElement("textarea");
  textArea.value = value;
  textArea.setAttribute("readonly", "");
  textArea.style.position = "fixed";
  textArea.style.top = "0";
  textArea.style.left = "-9999px";
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textArea);
  }
}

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

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleCreate} className="bg-white rounded-3xl border border-lavender/20 shadow-book p-6 flex flex-col gap-4">
        <div className="space-y-1">
          <label htmlFor="shelf-name" className="text-sm font-bold text-charcoal">
            本棚名
          </label>
          <p className="text-sm text-charcoal-light">
            例: 2026年卒 同期会、家族旅行メモリーズ
          </p>
        </div>
        <p className="rounded-2xl border border-lavender/20 bg-lavender/10 px-4 py-3 text-xs leading-relaxed text-charcoal-light">
          入力された参加者の回答は、質問・本文・画像を生成するために外部AIサービスで処理されます。
          健康情報、金融情報、本人確認書類などの機微情報は入力しないでください。
        </p>
        <input
          id="shelf-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="本棚の名前を入力"
          className="px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
        />
        <div className="space-y-1">
          <label htmlFor="shelf-event-date" className="text-sm font-bold text-charcoal">
            開催日(任意)
          </label>
          <p className="text-sm text-charcoal-light">
            設定すると本棚に「同窓会まであと◯日」のカウントダウンが表示されます。
          </p>
          <input
            id="shelf-event-date"
            type="date"
            value={eventDate}
            onChange={(event) => setEventDate(event.target.value)}
            className="px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="shelf-description" className="text-sm font-bold text-charcoal">
            幹事からのメッセージ(任意)
          </label>
          <p className="text-sm text-charcoal-light">
            例: 当日までにみんなの絵本を読んでおいてね。会場は◯◯ホテルです。
          </p>
          <textarea
            id="shelf-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={MAX_DESCRIPTION_LENGTH}
            rows={3}
            placeholder="本棚を見た人に伝えたいことを入力"
            className="w-full px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
          />
        </div>
        {error && (
          <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-sm border border-candy/20">
            {error}
          </div>
        )}
        <button type="submit" disabled={loading || !name.trim()} className="btn-primary disabled:opacity-50 self-start">
          {loading ? "本棚を準備しています..." : "本棚をつくる"}
        </button>
      </form>

      {createdShelf && (
        <div className="bg-gradient-to-br from-sunshine/10 via-white to-sky/10 rounded-3xl border border-sunshine/30 shadow-book p-6 flex flex-col gap-5">
          <div>
            <p className="text-sm font-bold text-charcoal-light">作成完了</p>
            <h2 className="text-2xl font-bold text-charcoal mt-1">{createdShelf.name}</h2>
          </div>

          <UrlShareBlock
            label="参加URL"
            value={joinUrl}
            fileName={`${createdShelf.name}-参加URL-QRコード`}
            description="参加者はこの URL から名前を入力して、作成した絵本を本棚に追加できます。"
          />

          <UrlShareBlock
            label="閲覧URL"
            value={shareUrl}
            fileName={`${createdShelf.name}-閲覧URL-QRコード`}
            description="こちらは完成した絵本を一覧で見るための公開 URL です。"
          />
        </div>
      )}
    </div>
  );
}
