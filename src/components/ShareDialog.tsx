"use client";

import { useState } from "react";

interface Props {
  bookId: string;
  existingUuid: string | null;
}

export default function ShareDialog({ bookId, existingUuid }: Props) {
  const [uuid, setUuid] = useState<string | null>(existingUuid);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shareUrl = uuid
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/share/${uuid}`
    : null;

  const createShareLink = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/books/${bookId}/share`, {
        method: "POST",
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || "共有リンクの作成に失敗しました");
        setLoading(false);
        return;
      }
      setUuid(json.data.uuid);
    } catch {
      setError("通信エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  const copyUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const input = document.createElement("input");
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="bg-cream rounded-2xl border border-washi-dark p-5">
      <h3 className="text-lg font-bold text-sumi mb-3">
        家族に共有する
      </h3>

      {shareUrl ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-sumi-light">
            このURLを家族に送ると、絵本を見てもらえます（30日間有効）
          </p>
          <div className="flex gap-2">
            <input
              value={shareUrl}
              readOnly
              className="flex-1 px-4 py-3 bg-washi rounded-xl text-sm text-sumi border border-washi-dark"
            />
            <button onClick={copyUrl} className="btn-secondary text-sm">
              {copied ? "コピーしました！" : "コピー"}
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={createShareLink}
          disabled={loading}
          className="btn-primary disabled:opacity-50"
        >
          {loading ? "作成中..." : "共有リンクをつくる"}
        </button>
      )}

      {error && (
        <p className="text-shu text-sm mt-2">{error}</p>
      )}
    </div>
  );
}
