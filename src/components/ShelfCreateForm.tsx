"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { toDataURL } from "qrcode";
import { copyTextToClipboard } from "@/lib/clipboard";
import { buildShelfInviteMessage } from "@/lib/shelfMessages";
import {
  AlertCircleIcon,
  BookOpenIcon,
  CheckIcon,
  ChevronRightIcon,
  LinkIcon,
  PencilIcon,
  ShareIcon,
} from "@/components/Icons";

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

function formatShelfDate(value: string | null): string | null {
  if (!value) return null;

  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function CopyButton({ label, value }: { label: string; value: string }) {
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
      <button
        type="button"
        onClick={handleCopy}
        className="btn-secondary text-sm px-4 py-2"
        aria-label={`${label}をコピー`}
      >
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
        aria-label={`${label}のQRコードをPNGでダウンロード`}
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
          aria-label={`${label}のURL`}
          className="flex-1 rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
        />
        <CopyButton label={label} value={value} />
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
  const [successView, setSuccessView] = useState<"invite" | "shelf">("invite");
  const [expandedShareTool, setExpandedShareTool] = useState<"url" | "qr" | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteCopyFailed, setInviteCopyFailed] = useState(false);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const joinUrl = useMemo(
    () => (createdShelf ? `${origin}/join/${createdShelf.joinToken}` : ""),
    [createdShelf, origin]
  );
  const shareUrl = useMemo(
    () => (createdShelf ? `${origin}/shelf/${createdShelf.shareUuid}` : ""),
    [createdShelf, origin]
  );
  const inviteMessage = useMemo(
    () =>
      createdShelf
        ? buildShelfInviteMessage({
            shelfName: createdShelf.name,
            eventDate: createdShelf.eventDate,
            answerDeadline: createdShelf.answerDeadline,
            joinUrl,
            shareUrl,
          })
        : "",
    [createdShelf, joinUrl, shareUrl]
  );

  const handleInviteCopy = async () => {
    const didCopy = await copyTextToClipboard(inviteMessage);
    setInviteCopied(didCopy);
    setInviteCopyFailed(!didCopy);

    if (didCopy) {
      setTimeout(() => setInviteCopied(false), 6000);
    }
  };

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
    const eventDateLabel = formatShelfDate(createdShelf.eventDate);
    const answerDeadlineLabel = formatShelfDate(createdShelf.answerDeadline);

    return (
      <div className="shelf-success-hub animate-fade-up">
        <section className="shelf-success-hero" aria-labelledby="shelf-success-title">
          <span className="shelf-success-check" aria-hidden>
            <CheckIcon size={27} />
          </span>
          <h2 id="shelf-success-title" className="app-display">本棚ができました</h2>
          <p>みんなの絵本が集まる本棚をつくりました。</p>
          <strong className="app-display">{createdShelf.name}</strong>
          {eventDateLabel || answerDeadlineLabel ? (
            <dl className="shelf-success-meta">
              {eventDateLabel ? (
                <div><dt>イベント</dt><dd>{eventDateLabel}</dd></div>
              ) : null}
              {answerDeadlineLabel ? (
                <div><dt>回答の締切</dt><dd>{answerDeadlineLabel}</dd></div>
              ) : null}
            </dl>
          ) : null}
        </section>

        <div className="shelf-success-tabs" role="tablist" aria-label="本棚作成後の操作">
          <button
            type="button"
            role="tab"
            aria-selected={successView === "invite"}
            aria-controls="shelf-invite-panel"
            id="shelf-invite-tab"
            onClick={() => {
              setSuccessView("invite");
              setExpandedShareTool(null);
            }}
          >
            <LinkIcon size={20} />
            仲間を招待
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={successView === "shelf"}
            aria-controls="shelf-view-panel"
            id="shelf-view-tab"
            onClick={() => {
              setSuccessView("shelf");
              setExpandedShareTool(null);
            }}
          >
            <BookOpenIcon size={20} />
            本棚を見る
          </button>
        </div>

        {successView === "invite" ? (
          <section
            className="shelf-success-panel"
            role="tabpanel"
            id="shelf-invite-panel"
            aria-labelledby="shelf-invite-tab"
          >
            <div className="shelf-success-panel-heading">
              <p className="shelf-success-kicker">LINEで招待する</p>
              <p>インタビューに答えるよう、仲間に案内しましょう。</p>
            </div>

            <button type="button" onClick={handleInviteCopy} className="shelf-success-primary">
              {inviteCopied ? <CheckIcon size={21} /> : <LinkIcon size={21} />}
              {inviteCopied ? "コピーしました" : "招待メッセージをコピー"}
            </button>
            <p className="shelf-success-copy-hint" role="status" aria-live="polite">
              {inviteCopyFailed
                ? "コピーできませんでした。参加URLを開いて手動でコピーしてください。"
                : inviteCopied
                  ? "LINEを開いて、そのまま貼り付けられます。"
                  : "コピー後、LINEのトークに貼り付けて送れます。"}
            </p>

            <div className="shelf-success-tools">
              <button
                type="button"
                className="shelf-success-tool"
                aria-expanded={expandedShareTool === "url"}
                aria-controls="join-url-tool"
                onClick={() => setExpandedShareTool(expandedShareTool === "url" ? null : "url")}
              >
                <span><LinkIcon size={22} /></span>
                <span><strong>参加URLをコピー</strong><small>URLだけを送りたいときに使います。</small></span>
                <ChevronRightIcon size={19} />
              </button>
              {expandedShareTool === "url" ? (
                <div id="join-url-tool" className="shelf-success-tool-panel">
                  <p className="text-sm font-bold text-charcoal">参加URL（仲間に配る）</p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input
                      readOnly
                      value={joinUrl}
                      aria-label="参加URL（仲間に配る）のURL"
                      className="flex-1 rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
                    />
                    <CopyButton label="参加URL（仲間に配る）" value={joinUrl} />
                  </div>
                  <p className="mt-2 text-xs text-charcoal-light">
                    受け取った人は名前を入れて、すぐインタビューを始められます。
                  </p>
                </div>
              ) : null}

              <button
                type="button"
                className="shelf-success-tool"
                aria-expanded={expandedShareTool === "qr"}
                aria-controls="join-qr-tool"
                onClick={() => setExpandedShareTool(expandedShareTool === "qr" ? null : "qr")}
              >
                <span aria-hidden><ShareIcon size={22} /></span>
                <span><strong>QRコードを表示</strong><small>印刷物や会場での案内に便利です。</small></span>
                <ChevronRightIcon size={19} />
              </button>
              {expandedShareTool === "qr" ? (
                <div id="join-qr-tool" className="shelf-success-tool-panel">
                  <QrCodeDownload
                    label="参加URL（仲間に配る）"
                    fileName={`${createdShelf.name}-参加URL-QRコード`}
                    value={joinUrl}
                  />
                </div>
              ) : null}
            </div>
          </section>
        ) : (
          <section
            className="shelf-success-panel"
            role="tabpanel"
            id="shelf-view-panel"
            aria-labelledby="shelf-view-tab"
          >
            <div className="shelf-success-panel-heading">
              <p className="shelf-success-kicker">できあがった本棚を見る</p>
              <p>集まった絵本を確認したり、閲覧用URLをみんなに共有できます。</p>
            </div>
            <a href={`/shelf/${createdShelf.shareUuid}`} className="shelf-success-primary">
              <BookOpenIcon size={22} />
              本棚を開く
            </a>
            <div className="shelf-success-view-share">
              <UrlShareBlock
                label="閲覧URL（読む専用）"
                value={shareUrl}
                fileName={`${createdShelf.name}-閲覧URL-QRコード`}
                description="完成した絵本を一覧で読むための公開ページです。"
              />
            </div>
          </section>
        )}

        <aside className="shelf-success-management">
          <AlertCircleIcon size={23} />
          <div>
            <strong>本棚の管理はこのブラウザで行います。</strong>
            <p>このページをブックマークしておくと、あとから確認しやすくなります。</p>
          </div>
          <a href={`/shelf/${createdShelf.shareUuid}`}>
            <BookOpenIcon size={20} />
            本棚を開く
          </a>
        </aside>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="shelf-create-flow" aria-label="本棚作成後の流れ">
        <li>
          <span aria-hidden><PencilIcon size={18} /></span>
          <strong>作る</strong>
          <small>名前を決める</small>
        </li>
        <li>
          <span aria-hidden><LinkIcon size={18} /></span>
          <strong>URLを配る</strong>
          <small>仲間に知らせる</small>
        </li>
        <li>
          <span aria-hidden><BookOpenIcon size={18} /></span>
          <strong>絵本が集まる</strong>
          <small>完成を待つ</small>
        </li>
      </ol>

      <form
        onSubmit={handleCreate}
        aria-busy={loading}
        className="shelf-create-form flex flex-col gap-5"
      >
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <label htmlFor="shelf-name" className="text-base font-bold text-ink">
              本棚名
            </label>
            <span className="rounded-md border border-accent/50 px-2 py-0.5 text-[11px] font-bold leading-5 text-accent-deep">
              必須
            </span>
          </div>
          <input
            id="shelf-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例：2026年卒 同期会、家族旅行メモリーズ"
            required
            autoComplete="off"
            className="shelf-create-input"
          />
        </div>

        <details className="shelf-create-optional group">
          <summary>
            <span>
              <strong>日程やメッセージを追加</strong>
              <small>任意</small>
            </span>
          </summary>
          <div className="shelf-create-optional__content">
            <div className="space-y-1.5">
              <label htmlFor="shelf-event-date" className="text-sm font-bold text-ink">
                開催日（任意）
              </label>
              <p className="text-xs leading-relaxed text-ink-3">
                本棚にイベントまでの日数を表示します。
              </p>
              <input
                id="shelf-event-date"
                type="date"
                value={eventDate}
                onChange={(event) => setEventDate(event.target.value)}
                className="shelf-create-input"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="shelf-answer-deadline" className="text-sm font-bold text-ink">
                回答締切（任意）
              </label>
              <p className="text-xs leading-relaxed text-ink-3">
                招待文と参加ページに締切を表示します。
              </p>
              <input
                id="shelf-answer-deadline"
                type="date"
                value={answerDeadline}
                onChange={(event) => setAnswerDeadline(event.target.value)}
                className="shelf-create-input"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="shelf-description" className="text-sm font-bold text-ink">
                幹事からのメッセージ（任意）
              </label>
              <textarea
                id="shelf-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={MAX_DESCRIPTION_LENGTH}
                rows={3}
                placeholder="例：当日までにみんなの絵本を読んでおいてね。"
                className="shelf-create-input min-h-28 resize-y"
              />
            </div>
          </div>
        </details>

        <section className="space-y-3" aria-labelledby="shelf-preview-title">
          <div>
            <h2 id="shelf-preview-title" className="text-base font-bold text-ink">
              完成イメージ
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-3">
              このような本棚の招待ページが作成されます。
            </p>
          </div>
          <div className="shelf-create-preview">
            <div className="shelf-create-preview__copy">
              <p className="app-display text-[16px] text-ink sm:text-2xl">みんなでつくる絵本</p>
              <p className="text-[10px] leading-loose text-ink-2 sm:text-sm">
                思い出の写真と言葉で、<br />一冊の絵本をつくりましょう。
              </p>
              <span>URLを共有して参加を募集</span>
            </div>
            <Image
              src="/shelf-create-preview.png"
              alt="絵本と家族写真が飾られた、仲間を招く本棚のイメージ"
              width={1862}
              height={845}
              sizes="(max-width: 639px) 44vw, 280px"
              className="shelf-create-preview__image"
              priority
            />
          </div>
        </section>

        <p className="border-t border-line pt-3 text-[11px] leading-relaxed text-ink-3 sm:text-xs">
          入力情報と参加者の回答は、招待ページと絵本の生成に使用し、外部AIサービスで処理されます。機微情報は入力しないでください。
        </p>
        {error && (
          <div
            className="bg-[#fff1ee] text-[#9d3328] px-4 py-3 rounded-xl text-sm border border-[#c0392b]/20"
            role="alert"
            aria-live="assertive"
          >
            {error}
          </div>
        )}
        <button
          type="submit"
          disabled={loading || !name.trim()}
          className="shelf-create-submit"
        >
          {loading ? "本棚を準備しています..." : "無料で本棚をつくる"}
        </button>
      </form>
    </div>
  );
}
