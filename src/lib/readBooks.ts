"use client";

import { safeGetLocalStorage, safeSetLocalStorage } from "@/lib/browserStorage";

const READ_BOOKS_STORAGE_KEY = "ehon_read_books";
const MAX_TRACKED_BOOKS = 500;

export function getReadBookIds(): string[] {
  const raw = safeGetLocalStorage(READ_BOOKS_STORAGE_KEY);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
}

export function markBookAsRead(bookId: string): void {
  const current = getReadBookIds();
  if (current.includes(bookId)) return;

  const next = [...current, bookId].slice(-MAX_TRACKED_BOOKS);
  safeSetLocalStorage(READ_BOOKS_STORAGE_KEY, JSON.stringify(next));
}
