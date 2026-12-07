"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  MAX_SHELF_GROUP_LENGTH,
  MAX_SHELF_GROUPS,
  parseShelfGroupsInput,
} from "@/lib/shelfGroups";

type Props = {
  id: string;
  label: string;
  hint: string;
  groups: string[];
  onChange: (groups: string[]) => void;
  inputClassName?: string;
};

/**
 * Reusable class/group chip editor shared by shelf creation (/shelf/new)
 * and organizer shelf management (/shelf/[shareUuid]).
 */
export default function ShelfGroupsEditor({
  id,
  label,
  hint,
  groups,
  onChange,
  inputClassName,
}: Props) {
  const t = useTranslations("shelfCreate.form");
  const [draft, setDraft] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const commitDraft = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setLocalError(null);
      return;
    }
    const parsed = parseShelfGroupsInput([...groups, ...trimmed.split(/[\r\n,、，]+/)]);
    if (!parsed.ok) {
      if (parsed.code === "tooMany") {
        setLocalError(t("groupsTooMany", { max: MAX_SHELF_GROUPS }));
      } else if (parsed.code === "tooLong") {
        setLocalError(t("groupsTooLong", { max: MAX_SHELF_GROUP_LENGTH }));
      }
      return;
    }
    onChange(parsed.groups);
    setDraft("");
    setLocalError(null);
  };

  const handleRemove = (target: string) => {
    onChange(groups.filter((item) => item !== target));
    setLocalError(null);
  };

  const handleInsertExample = () => {
    const parsed = parseShelfGroupsInput(t("groupsExampleItems"));
    if (parsed.ok) {
      onChange(parsed.groups);
      setDraft("");
      setLocalError(null);
    }
  };

  const atLimit = groups.length >= MAX_SHELF_GROUPS;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-bold text-ink">
          {label}
        </label>
        {groups.length > 0 && (
          <span className="text-xs font-medium text-ink-3">
            {t("groupsCount", { count: groups.length, max: MAX_SHELF_GROUPS })}
          </span>
        )}
      </div>
      <p className="text-xs leading-relaxed text-ink-3">{hint}</p>

      {groups.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={label}>
          {groups.map((group) => (
            <li
              key={group}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-paper-card px-3 py-1.5 text-sm font-bold text-ink"
            >
              <span>{group}</span>
              <button
                type="button"
                onClick={() => handleRemove(group)}
                aria-label={t("groupsRemoveAria", { group })}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-ink/10 hover:text-ink"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={id}
          type="text"
          value={draft}
          disabled={atLimit}
          onChange={(event) => {
            setDraft(event.target.value);
            if (localError) setLocalError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitDraft(draft);
            }
          }}
          onBlur={() => commitDraft(draft)}
          placeholder={t("groupsPlaceholder")}
          autoComplete="off"
          className={
            inputClassName ??
            "flex-1 rounded-2xl border border-charcoal/15 bg-snow px-4 py-3 text-sm focus:border-lavender focus:outline-hidden disabled:opacity-50"
          }
        />
        <button
          type="button"
          disabled={atLimit || !draft.trim()}
          onMouseDown={(event) => {
            // Keep input blur from double-firing before click on desktop.
            event.preventDefault();
          }}
          onClick={() => commitDraft(draft)}
          className="btn-secondary shrink-0 px-4 py-2 text-sm disabled:opacity-50"
        >
          {t("groupsAdd")}
        </button>
      </div>

      {groups.length === 0 && (
        <button
          type="button"
          onClick={handleInsertExample}
          className="text-xs font-bold text-accent-deep underline underline-offset-2"
        >
          {t("groupsExample")}
        </button>
      )}

      {localError && (
        <p className="text-xs font-medium text-[#9d3328]" role="alert">
          {localError}
        </p>
      )}
    </div>
  );
}
