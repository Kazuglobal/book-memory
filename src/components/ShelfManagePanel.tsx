"use client";

import { useState } from "react";

const MAX_NAME_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 500;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

type Props = {
  shelfId: string;
  initialName: string;
  initialEventDate: string | null;
  initialAnswerDeadline: string | null;
  initialDescription: string | null;
  initialJoinToken: string;
};

function validateFields(
  name: string,
  eventDate: string,
  answerDeadline: string,
  description: string
): string | null {
  if (!name.trim()) return "本棚名は必須です";
  if (name.length > MAX_NAME_LENGTH) return `本棚名は${MAX_NAME_LENGTH}文字以内で入力してください`;
  if (description.length > MAX_DESCRIPTION_LENGTH)
    return `メッセージは${MAX_DESCRIPTION_LENGTH}文字以内で入力してください`;
  if (eventDate && !DATE_PATTERN.test(eventDate))
    return "開催日はYYYY-MM-DD形式で入力してください";
  if (answerDeadline && !DATE_PATTERN.test(answerDeadline))
    return "回答締切はYYYY-MM-DD形式で入力してください";
  return null;
}

export default function ShelfManagePanel({
  shelfId,
  initialName,
  initialEventDate,
  initialAnswerDeadline,
  initialDescription,
  initialJoinToken,
}: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initialName);
  const [eventDate, setEventDate] = useState(initialEventDate ?? "");
  const [answerDeadline, setAnswerDeadline] = useState(initialAnswerDeadline ?? "");
  const [description, setDescription] = useState(initialDescription ?? "");
  const [joinToken, setJoinToken] = useState(initialJoinToken);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const joinUrl = `${origin}/join/${joinToken}`;

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSuccessMessage(null);
    setError(null);

    const validationError = validateFields(name, eventDate, answerDeadline, description);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);

    try {
      const res = await fetch(`/api/shelves/${shelfId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          eventDate: eventDate || null,
          answerDeadline: answerDeadline || null,
          description: description.trim() || null,
        }),
      });
      const json = await res.json();

      if (!json.success) {
        setError(json.error || "保存に失敗しました");
        return;
      }

      setSuccessMessage("保存しました");
    } catch {
      setError("通信エラーが発生しました");
    } finally {
      setSaving(false);
    }
  };

  const handleRotate = async () => {
    setSuccessMessage(null);
    setError(null);
    setRotating(true);

    try {
      const res = await fetch(`/api/shelves/${shelfId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rotateJoinToken: true }),
      });
      const json = await res.json();

      if (!json.success) {
        setError(json.error || "参加URLの更新に失敗しました");
        return;
      }

      setJoinToken(json.data.shelf.joinToken);
      setConfirmRotate(false);
      setSuccessMessage("参加URLを更新しました");
    } catch {
      setError("通信エラーが発生しました");
    } finally {
      setRotating(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-secondary text-sm px-4 py-2"
      >
        本棚を管理する
      </button>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-lavender/20 shadow-book p-6 flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-charcoal">本棚を管理する</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-charcoal-light underline"
        >
          閉じる
        </button>
      </div>

      <form onSubmit={handleSave} className="flex flex-col gap-4">
        <div className="space-y-1">
          <label htmlFor="manage-shelf-name" className="text-sm font-bold text-charcoal">
            本棚名
          </label>
          <input
            id="manage-shelf-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_NAME_LENGTH}
            className="w-full px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="manage-shelf-event-date" className="text-sm font-bold text-charcoal">
            開催日(任意)
          </label>
          <input
            id="manage-shelf-event-date"
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="manage-shelf-answer-deadline" className="text-sm font-bold text-charcoal">
            回答締切(任意)
          </label>
          <p className="text-xs text-charcoal-light">
            リマインド文面と参加ページに表示されます。
          </p>
          <input
            id="manage-shelf-answer-deadline"
            type="date"
            value={answerDeadline}
            onChange={(e) => setAnswerDeadline(e.target.value)}
            className="px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="manage-shelf-description" className="text-sm font-bold text-charcoal">
            幹事からのメッセージ(任意)
          </label>
          <textarea
            id="manage-shelf-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={MAX_DESCRIPTION_LENGTH}
            rows={3}
            className="w-full px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-none focus:border-lavender"
          />
        </div>

        {successMessage && (
          <p className="text-sm text-mint-dark" role="status">
            {successMessage}
          </p>
        )}
        {error && (
          <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-sm border border-candy/20">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="btn-primary disabled:opacity-50 self-start"
        >
          {saving ? "保存中..." : "変更を保存する"}
        </button>
      </form>

      <div className="border-t border-charcoal/10 pt-5 flex flex-col gap-3">
        <p className="text-sm font-bold text-charcoal">参加URL</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={joinUrl}
            aria-label="現在の参加URL"
            className="flex-1 rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
          />
        </div>
        <p className="text-xs text-charcoal-light">
          参加URLを更新すると、古いURLは無効になります。
        </p>

        {!confirmRotate ? (
          <button
            type="button"
            onClick={() => setConfirmRotate(true)}
            className="btn-secondary text-sm px-4 py-2 self-start"
          >
            参加URLを更新する
          </button>
        ) : (
          <div className="flex flex-col gap-2 rounded-2xl border border-candy/20 bg-candy/5 p-4">
            <p className="text-sm text-candy-dark">
              本当に参加URLを更新しますか？古いURLからは参加できなくなります。
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleRotate}
                disabled={rotating}
                className="btn-primary text-sm px-4 py-2 disabled:opacity-50"
              >
                {rotating ? "更新中..." : "更新する"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRotate(false)}
                className="btn-secondary text-sm px-4 py-2"
              >
                キャンセル
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
