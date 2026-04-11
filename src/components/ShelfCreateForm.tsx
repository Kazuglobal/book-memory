"use client";

import { useMemo, useState } from "react";

type CreatedShelf = {
  id: string;
  name: string;
  joinToken: string;
  shareUuid: string;
  createdAt: string;
};

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button type="button" onClick={handleCopy} className="btn-secondary text-sm px-4 py-2">
      {copied ? "コピー済み" : "コピー"}
    </button>
  );
}

export default function ShelfCreateForm() {
  const [name, setName] = useState("");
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
        body: JSON.stringify({ name }),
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
        <input
          id="shelf-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="本棚の名前を入力"
          className="px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
        />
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

          <div className="space-y-3">
            <p className="text-sm font-bold text-charcoal">参加URL</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                readOnly
                value={joinUrl}
                className="flex-1 px-4 py-3 rounded-2xl border border-mint/30 bg-white text-sm text-charcoal"
              />
              <CopyButton value={joinUrl} />
            </div>
            <p className="text-xs text-charcoal-light">
              参加者はこの URL から名前を入力して、作成した絵本を本棚に追加できます。
            </p>
          </div>

          <div className="space-y-3">
            <p className="text-sm font-bold text-charcoal">閲覧URL</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                readOnly
                value={shareUrl}
                className="flex-1 px-4 py-3 rounded-2xl border border-sky/30 bg-white text-sm text-charcoal"
              />
              <CopyButton value={shareUrl} />
            </div>
            <p className="text-xs text-charcoal-light">
              こちらは完成した絵本を一覧で見るための公開 URL です。
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
