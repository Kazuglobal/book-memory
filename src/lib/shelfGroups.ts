export const MAX_SHELF_GROUPS = 12;
export const MAX_SHELF_GROUP_LENGTH = 30;

// Tab ids live in their own namespace, apart from the class names organizers
// type. A class may be called anything ("__all__" included), so a name is never
// used as a tab id directly: built-in tabs are "builtin:*" and a class tab is
// "group:" + its name. The prefixes differ, so no name can equal a built-in id
// (Codex review 2026-12-06).
export const ALL_SHELF_GROUPS_ID = "builtin:all";
export const UNGROUPED_SHELF_BOOKS_ID = "builtin:ungrouped";
const GROUP_TAB_PREFIX = "group:";

/** The tab id for a class/group name. */
export function shelfGroupTabId(groupName: string): string {
  return `${GROUP_TAB_PREFIX}${groupName}`;
}

export type ParseShelfGroupsResult =
  | { ok: true; groups: string[] }
  | { ok: false; code: "invalid" | "tooMany" | "tooLong" };

function splitRawGroupString(raw: string): string[] {
  return raw
    .split(/[\r\n,、，]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Normalize and validate an optional list of shelf class/group labels.
 * Accepts string[] or a comma/newline-separated string; empty/null/undefined
 * resolves to an empty list (no class tabs on the shelf).
 */
export function parseShelfGroupsInput(value: unknown): ParseShelfGroupsResult {
  if (value === undefined || value === null || value === "") {
    return { ok: true, groups: [] };
  }

  let rawItems: string[];
  if (typeof value === "string") {
    rawItems = splitRawGroupString(value);
  } else if (Array.isArray(value)) {
    rawItems = [];
    for (const item of value) {
      if (typeof item !== "string") {
        return { ok: false, code: "invalid" };
      }
      const trimmed = item.trim();
      if (trimmed) {
        rawItems.push(trimmed);
      }
    }
  } else {
    return { ok: false, code: "invalid" };
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of rawItems) {
    if (item.length > MAX_SHELF_GROUP_LENGTH) {
      return { ok: false, code: "tooLong" };
    }
    if (!seen.has(item)) {
      seen.add(item);
      deduped.push(item);
    }
  }

  if (deduped.length > MAX_SHELF_GROUPS) {
    return { ok: false, code: "tooMany" };
  }

  return { ok: true, groups: deduped };
}

export function serializeShelfGroups(groups: readonly string[]): string | null {
  if (groups.length === 0) {
    return null;
  }
  return JSON.stringify(groups);
}

export function deserializeShelfGroups(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const result: string[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      result.push(trimmed);
    }
    return result;
  } catch {
    return [];
  }
}

export interface ShelfGroupTab {
  /** Internal id (namespaced, see ALL_SHELF_GROUPS_ID). Never shown or put in a URL. */
  id: string;
  label: string;
  count: number;
  /** True when this tab corresponds to a real class/group name (not All / Other). */
  isNamedGroup: boolean;
  /** The class/group name for a named tab (what goes in ?group= and join links); null for All / Other. */
  groupName: string | null;
}

/**
 * Build tab metadata for a shelf with configured groups and/or books tagged with
 * a groupName. Returns an empty array when the shelf has neither configured
 * groups nor any grouped books (preserving flat shelves with zero extra chrome).
 */
export function buildShelfGroupTabs(
  configuredGroups: readonly string[],
  books: readonly { groupName?: string | null }[],
  labels: { all: string; ungrouped: string }
): ShelfGroupTab[] {
  const counts = new Map<string, number>();
  let ungroupedCount = 0;
  const extraGroups: string[] = [];
  const configuredSet = new Set(configuredGroups);

  for (const book of books) {
    const name = book.groupName?.trim() || "";
    if (!name) {
      ungroupedCount += 1;
      continue;
    }
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (!configuredSet.has(name) && !extraGroups.includes(name)) {
      extraGroups.push(name);
    }
  }

  const orderedNames = [...configuredGroups, ...extraGroups];
  if (orderedNames.length === 0) {
    return [];
  }

  const tabs: ShelfGroupTab[] = [
    {
      id: ALL_SHELF_GROUPS_ID,
      label: labels.all,
      count: books.length,
      isNamedGroup: false,
      groupName: null,
    },
    ...orderedNames.map((name) => ({
      id: shelfGroupTabId(name),
      label: name,
      count: counts.get(name) ?? 0,
      isNamedGroup: true,
      groupName: name,
    })),
  ];

  if (ungroupedCount > 0) {
    tabs.push({
      id: UNGROUPED_SHELF_BOOKS_ID,
      label: labels.ungrouped,
      count: ungroupedCount,
      isNamedGroup: false,
      groupName: null,
    });
  }

  return tabs;
}

export function filterBooksByShelfGroup<T extends { groupName?: string | null }>(
  books: readonly T[],
  selectedGroupId: string
): T[] {
  if (selectedGroupId === ALL_SHELF_GROUPS_ID) {
    return [...books];
  }
  if (selectedGroupId === UNGROUPED_SHELF_BOOKS_ID) {
    return books.filter((book) => !book.groupName?.trim());
  }
  if (!selectedGroupId.startsWith(GROUP_TAB_PREFIX)) {
    // Not a tab id buildShelfGroupTabs made (e.g. a bare class name): match nothing.
    return [];
  }
  const groupName = selectedGroupId.slice(GROUP_TAB_PREFIX.length);
  return books.filter((book) => (book.groupName?.trim() || "") === groupName);
}

/**
 * The class name asked for in ?group=. Next passes a repeated key
 * (?group=a&group=b) as an array; take the first value instead of crashing.
 */
export function requestedShelfGroup(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value.trim() : "";
}

export function appendShelfGroupQuery(href: string, groupName: string | null | undefined): string {
  const trimmed = groupName?.trim();
  if (!trimmed) {
    return href;
  }
  const separator = href.includes("?") ? "&" : "?";
  return `${href}${separator}group=${encodeURIComponent(trimmed)}`;
}
