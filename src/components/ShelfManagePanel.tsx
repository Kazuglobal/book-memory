"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import ShelfGroupsEditor from "@/components/ShelfGroupsEditor";
import { readApiResponse } from "@/lib/clientApi";

const MAX_NAME_LENGTH = 80;
const MAX_DESCRIPTION_LENGTH = 500;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

type Translator = ReturnType<typeof useTranslations<"shelfManage">>;

type Props = {
  shelfId: string;
  initialName: string;
  initialEventDate: string | null;
  initialAnswerDeadline: string | null;
  initialDescription: string | null;
  initialGroups?: string[];
  initialJoinToken: string;
};

function validateFields(
  t: Translator,
  name: string,
  eventDate: string,
  answerDeadline: string,
  description: string
): string | null {
  if (!name.trim()) return t("panel.validation.nameRequired");
  if (name.length > MAX_NAME_LENGTH)
    return t("panel.validation.nameTooLong", { max: MAX_NAME_LENGTH });
  if (description.length > MAX_DESCRIPTION_LENGTH)
    return t("panel.validation.descriptionTooLong", { max: MAX_DESCRIPTION_LENGTH });
  if (eventDate && !DATE_PATTERN.test(eventDate))
    return t("panel.validation.eventDateFormat");
  if (answerDeadline && !DATE_PATTERN.test(answerDeadline))
    return t("panel.validation.answerDeadlineFormat");
  return null;
}

export default function ShelfManagePanel({
  shelfId,
  initialName,
  initialEventDate,
  initialAnswerDeadline,
  initialDescription,
  initialGroups = [],
  initialJoinToken,
}: Props) {
  const t = useTranslations("shelfManage");
  const tCommon = useTranslations("common");
  // The shelf page around this panel (title, dates, join buttons, reminder
  // text) is server-rendered: refresh it after a change, or it keeps showing
  // the old values — including a join link that no longer works (UX-09).
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initialName);
  const [eventDate, setEventDate] = useState(initialEventDate ?? "");
  const [answerDeadline, setAnswerDeadline] = useState(initialAnswerDeadline ?? "");
  const [description, setDescription] = useState(initialDescription ?? "");
  const [groups, setGroups] = useState<string[]>(initialGroups);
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

    const validationError = validateFields(t, name, eventDate, answerDeadline, description);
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
          groups,
        }),
      });
      const json = await readApiResponse(res);

      if (!json.success) {
        setError(json.error || t("panel.errors.saveFailed"));
        return;
      }

      setSuccessMessage(t("panel.saved"));
      router.refresh();
    } catch {
      setError(tCommon("errors.network"));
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
      const json = await readApiResponse(res);

      if (!json.success) {
        setError(json.error || t("panel.errors.rotateFailed"));
        return;
      }

      setJoinToken(json.data.shelf.joinToken);
      setConfirmRotate(false);
      setSuccessMessage(t("panel.rotateSuccess"));
      router.refresh();
    } catch {
      setError(tCommon("errors.network"));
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
        {t("panel.title")}
      </button>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-lavender/20 shadow-book p-6 flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-charcoal">{t("panel.title")}</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-charcoal-light underline"
        >
          {t("panel.close")}
        </button>
      </div>

      <form onSubmit={handleSave} className="flex flex-col gap-4">
        <div className="space-y-1">
          <label htmlFor="manage-shelf-name" className="text-sm font-bold text-charcoal">
            {t("panel.nameLabel")}
          </label>
          <input
            id="manage-shelf-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_NAME_LENGTH}
            className="w-full px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-hidden focus:border-lavender"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="manage-shelf-event-date" className="text-sm font-bold text-charcoal">
            {t("panel.eventDateLabel")}
          </label>
          <input
            id="manage-shelf-event-date"
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-hidden focus:border-lavender"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="manage-shelf-answer-deadline" className="text-sm font-bold text-charcoal">
            {t("panel.answerDeadlineLabel")}
          </label>
          <p className="text-xs text-charcoal-light">
            {t("panel.answerDeadlineHint")}
          </p>
          <input
            id="manage-shelf-answer-deadline"
            type="date"
            value={answerDeadline}
            onChange={(e) => setAnswerDeadline(e.target.value)}
            className="px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-hidden focus:border-lavender"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="manage-shelf-description" className="text-sm font-bold text-charcoal">
            {t("panel.descriptionLabel")}
          </label>
          <textarea
            id="manage-shelf-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={MAX_DESCRIPTION_LENGTH}
            rows={3}
            className="w-full px-4 py-3 rounded-2xl border border-charcoal/15 bg-snow focus:outline-hidden focus:border-lavender"
          />
        </div>

        <ShelfGroupsEditor
          id="manage-shelf-groups"
          label={t("panel.groupsLabel")}
          hint={t("panel.groupsHint")}
          groups={groups}
          onChange={setGroups}
        />

        {successMessage && (
          <p className="text-sm text-mint-dark" role="status">
            {successMessage}
          </p>
        )}
        {error && (
          <div role="alert" className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-sm border border-candy/20">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="btn-primary disabled:opacity-50 self-start"
        >
          {saving ? t("panel.saving") : t("panel.saveButton")}
        </button>
      </form>

      <div className="border-t border-charcoal/10 pt-5 flex flex-col gap-3">
        <p className="text-sm font-bold text-charcoal">{t("panel.joinUrlTitle")}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={joinUrl}
            aria-label={t("panel.currentJoinUrlLabel")}
            className="flex-1 rounded-2xl border border-mint/30 bg-white px-4 py-3 text-sm text-charcoal"
          />
        </div>
        <p className="text-xs text-charcoal-light">
          {t("panel.rotateHint")}
        </p>

        {!confirmRotate ? (
          <button
            type="button"
            onClick={() => setConfirmRotate(true)}
            className="btn-secondary text-sm px-4 py-2 self-start"
          >
            {t("panel.rotateButton")}
          </button>
        ) : (
          <div className="flex flex-col gap-2 rounded-2xl border border-candy/20 bg-candy/5 p-4">
            <p className="text-sm text-candy-dark">
              {t("panel.rotateConfirm")}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleRotate}
                disabled={rotating}
                className="btn-primary text-sm px-4 py-2 disabled:opacity-50"
              >
                {rotating ? t("panel.rotating") : t("panel.rotateConfirmButton")}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRotate(false)}
                className="btn-secondary text-sm px-4 py-2"
              >
                {t("panel.cancel")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
