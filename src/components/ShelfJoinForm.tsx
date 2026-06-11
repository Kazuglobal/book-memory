"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { trackShelfEngagement } from "@/components/ShelfJoinCta";

export default function ShelfJoinForm({
  shelfName,
  joinToken,
}: {
  shelfName: string;
  joinToken: string;
}) {
  const router = useRouter();
  const [authorName, setAuthorName] = useState("");
  const [consented, setConsented] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStart = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/interviews", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shelfToken: joinToken,
          authorName,
        }),
      });
      const json = await response.json();

      if (!json.success) {
        setError(json.error || "参加の開始に失敗しました");
        return;
      }

      const source = new URLSearchParams(window.location.search).get("from");
      trackShelfEngagement({
        eventType: "interview_started",
        joinToken,
        location: "join_form",
        source,
      });

      router.push(`/interview/${json.data.interviewId}`);
    } catch {
      setError("通信エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleStart} className="bg-white rounded-3xl border border-lavender/20 shadow-book p-6 flex flex-col gap-5">
      <div className="space-y-1">
        <p className="text-sm font-bold text-charcoal-light">参加する本棚</p>
        <h2 className="text-2xl font-bold text-charcoal">{shelfName}</h2>
        <p className="text-sm text-charcoal-light">
          名前を入力すると、この本棚にあなたの絵本が自動で並びます。
        </p>
        <p className="text-xs text-charcoal-light/80">
          インタビューの続きは、このブラウザだけで開けます。読む相手には完成後の共有リンクを渡してください。
        </p>
      </div>

      <div className="bg-snow rounded-2xl border border-charcoal/10 px-4 py-3 space-y-2">
        <p className="text-xs text-charcoal-light leading-relaxed">
          完成した絵本は、この本棚を見られる人（本棚のURLを知っている全員）に自動で公開されます。
          公開をやめたいときは、完成後に絵本ページの共有設定からいつでも非公開にできます。
        </p>
        <label className="flex items-start gap-2 text-sm text-charcoal cursor-pointer">
          <input
            type="checkbox"
            checked={consented}
            onChange={(event) => setConsented(event.target.checked)}
            className="mt-1"
          />
          <span>完成した絵本がこの本棚に公開されることに同意します</span>
        </label>
      </div>

      <div className="space-y-2">
        <label htmlFor="author-name" className="text-sm font-bold text-charcoal">
          表示する名前
        </label>
        <input
          id="author-name"
          value={authorName}
          onChange={(event) => setAuthorName(event.target.value)}
          placeholder="例: 山田 太郎"
          className="px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
        />
      </div>

      {error && (
        <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-sm border border-candy/20">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || !authorName.trim() || !consented}
        className="btn-primary disabled:opacity-50 self-start"
      >
        {loading ? "インタビューを準備しています..." : "この名前で参加する"}
      </button>
    </form>
  );
}
