"use client";

import { useState } from "react";

export default function BookRecoveryForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/books/recover", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = await res.json();

      if (!json.success) {
        setError(json.error || "送信に失敗しました");
        return;
      }

      setSent(true);
    } catch {
      setError("通信エラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <div
        className="bg-cream rounded-2xl border border-washi-dark p-5"
        role="status"
        aria-live="polite"
      >
        <p className="text-sumi font-bold mb-2">メールを確認してください</p>
        <p className="text-sm text-sumi-light">
          ご入力のメールアドレスで購入記録が見つかった場合、絵本へのアクセスを復元するリンクをお送りしました。リンクの有効期限は30分です。
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-busy={loading}
      className="bg-cream rounded-2xl border border-washi-dark p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="recovery-email" className="text-sm font-bold text-sumi">
          購入時のメールアドレス
        </label>
        <input
          id="recovery-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="例: you@example.com"
          autoComplete="email"
          inputMode="email"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "recovery-email-help recovery-email-error" : "recovery-email-help"}
          className="px-4 py-3 bg-washi rounded-xl text-sm text-sumi border border-washi-dark focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-soft"
        />
        <p id="recovery-email-help" className="text-xs text-sumi-light">
          決済時に入力したメールアドレス宛に、絵本へのアクセスを復元するリンクをお送りします。
        </p>
      </div>

      {error && (
        <p id="recovery-email-error" className="text-shu text-sm" role="alert" aria-live="assertive">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading || !email.trim()}
        className="btn-primary disabled:opacity-50 self-start"
      >
        {loading ? "送信中..." : "復元リンクを送る"}
      </button>
    </form>
  );
}
