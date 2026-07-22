"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { trackShelfEngagement } from "@/components/ShelfJoinCta";
import { getStoredDisplayName, storeDisplayName } from "@/lib/displayName";

const JOIN_STEPS = [
  "名前を入力",
  "思い出インタビュー（約5問・3分）",
  "絵のスタイルを選ぶ",
  "プランを選んで完成・本棚に追加",
];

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

  useEffect(() => {
    const storedName = getStoredDisplayName();
    if (storedName) {
      setAuthorName((current) => current || storedName);
    }
  }, []);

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

      storeDisplayName(authorName);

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
    <form onSubmit={handleStart} className="bg-paper-card rounded-3xl border border-line shadow-book p-6 sm:p-8 flex flex-col gap-5">
      <div className="space-y-1">
        <p className="text-xs font-bold text-ink-3">参加する本棚</p>
        <h2 className="app-display text-2xl text-ink">{shelfName}</h2>
        <p className="text-sm text-ink-2 pt-1">
          名前を入力すると、この本棚にあなたの絵本が自動で並びます。
        </p>
        <p className="text-xs text-ink-3">
          インタビューの続きは、このブラウザだけで開けます。読む相手には完成後の共有リンクを渡してください。
        </p>
      </div>

      <ol
        className="flex flex-col gap-2 rounded-xl bg-paper-deep px-4 py-3 sm:flex-row sm:items-center sm:gap-1.5"
        aria-label="絵本完成までのステップ"
      >
        {JOIN_STEPS.map((step, index) => (
          <li key={step} className="flex items-center gap-2 text-xs text-ink">
            <span
              aria-hidden="true"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-white"
            >
              {index + 1}
            </span>
            <span className="font-bold">{step}</span>
            {index < JOIN_STEPS.length - 1 && (
              <span aria-hidden="true" className="hidden text-ink-3/50 sm:inline">
                →
              </span>
            )}
          </li>
        ))}
      </ol>

      <p className="-mt-2 text-xs text-ink-2 leading-relaxed">
        絵本の完成にはプランのお支払い（¥1,280〜）が必要です。幹事さんがまとめて支払い済みの本棚では、追加のお支払いなく作成できます。
      </p>

      <div className="space-y-2">
        <label htmlFor="author-name" className="text-sm font-bold text-ink">
          表示する名前
        </label>
        <input
          id="author-name"
          value={authorName}
          onChange={(event) => setAuthorName(event.target.value)}
          placeholder="例: 山田 太郎"
          className="w-full sm:max-w-sm px-4 py-3 rounded-xl border border-ink/15 bg-white focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-soft transition-shadow"
        />
      </div>

      <div className="bg-paper-deep rounded-xl border border-line px-4 py-3 space-y-2">
        <p className="text-xs text-ink-2 leading-relaxed">
          完成した絵本は、この本棚を見られる人（本棚のURLを知っている全員）に自動で公開されます。
          公開をやめたいときは、完成後に絵本ページの共有設定からいつでも非公開にできます。
        </p>
        <p className="text-xs text-ink-2 leading-relaxed">
          インタビューで入力した内容は、質問・本文・イラストの生成のために外部AIサービスで処理されます。詳しくは
          <a href="/legal/privacy" className="underline" target="_blank" rel="noreferrer">
            プライバシーポリシー
          </a>
          をご覧ください。
        </p>
        <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={consented}
            onChange={(event) => setConsented(event.target.checked)}
            className="mt-1 accent-[#c0704f]"
          />
          <span>完成した絵本がこの本棚に公開されることに同意します</span>
        </label>
      </div>

      {error && (
        <div className="bg-[#fff1ee] text-[#9d3328] px-4 py-3 rounded-xl text-sm border border-[#c0392b]/20">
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
