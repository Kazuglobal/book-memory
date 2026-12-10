import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getD1 } from "./cloudflare";
import { moderateBookContent } from "./geminiText";
import { checkBookPublicationRateLimit } from "./rateLimit";
import { SHARE_EXPIRY_DAYS } from "./constants";
import { apiErrorText, type ApiErrorKey } from "./apiErrors";
import type { SupportedLocale } from "./i18n";
import { bookContentCondition, matchesBookContent } from "./bookContentGuard";
import { createDatabaseId } from "./d1Atomic";
import { readBookProfile, type BookProfile } from "./bookProfile";

const include = { pages: { orderBy: { pageIndex: "asc" as const } }, shareLinks: { orderBy: { createdAt: "desc" as const } } };
type Snapshot = Prisma.BookGetPayload<{ include: typeof include }>;

export class BookPublicationError extends Error {
  constructor(readonly status: number, readonly key: ApiErrorKey) { super(key); }
}
export function bookPublicationErrorResponse(error: unknown, locale: SupportedLocale) {
  return error instanceof BookPublicationError
    ? NextResponse.json({ success: false, error: apiErrorText(locale, error.key) }, { status: error.status })
    : null;
}
const conflict = () => new BookPublicationError(409, "book.contentChanged");
const textOf = (book: Snapshot) => ({ title: book.title, pageTexts: book.pages.map(page => page.text), profileJson: book.profileJson ?? null });
const visibilityOf = (book: Snapshot) => JSON.stringify(book.shareLinks.map(link => [link.id, link.isPublic]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));

async function load(bookId: string) {
  const book = await prisma.book.findUnique({ where: { id: bookId }, include });
  if (!book) throw new BookPublicationError(404, "book.notFound");
  return book;
}
function requireFinished(book: Snapshot) {
  if (book.status !== "completed" && book.status !== "partial") throw new BookPublicationError(400, "book.editLockedWhileGenerating");
}
async function review(bookId: string, content: ReturnType<typeof textOf>, locale: SupportedLocale) {
  if (!(await checkBookPublicationRateLimit(bookId)).allowed) throw new BookPublicationError(429, "book.tooManyReviews");
  let allowed: boolean;
  const profile = readBookProfile(content.profileJson);
  const submission = {
    title: content.title,
    pageTexts: content.pageTexts,
    ...(profile ? { profile: { bio: profile.bio, links: profile.links } } : {}),
  };
  try { allowed = (await moderateBookContent(submission, locale)).allowed === true; }
  catch { throw new BookPublicationError(503, "book.moderationUnavailable"); }
  if (!allowed) throw new BookPublicationError(403, "book.contentRejected");
}

async function commit<T>(book: Snapshot, statements: (db: D1Database) => D1PreparedStatement[], mutation: (tx: Prisma.TransactionClient) => Promise<T>, d1Result: () => Promise<T>): Promise<T> {
  const db = getD1();
  if (!db) return prisma.$transaction(async tx => {
    const current = await tx.book.findUnique({ where: { id: book.id }, include });
    if (!matchesBookContent(current, textOf(book)) || !current || current.status !== book.status || visibilityOf(current) !== visibilityOf(book)) throw conflict();
    return mutation(tx);
  });
  const guard = bookContentCondition(book.id, textOf(book));
  const guardId = randomUUID();
  // The CHECK guard and every mutation commit or roll back together. Checking
  // visibility also invalidates a pending approval when sharing is revoked.
  const visibility = JSON.stringify(book.shareLinks.map(link => [link.id, link.isPublic ? 1 : 0]));
  const sql = guard.sql + ' AND EXISTS (SELECT 1 FROM "Book" WHERE "id" = ? AND "status" = ?) ' +
    'AND (SELECT COUNT(*) FROM "ShareLink" WHERE "bookId" = ?) = ? ' +
    'AND NOT EXISTS (SELECT 1 FROM "ShareLink" s WHERE s."bookId" = ? AND NOT EXISTS ' +
    '(SELECT 1 FROM json_each(?) e WHERE json_extract(e.value, \'$[0]\') = s."id" AND json_extract(e.value, \'$[1]\') = s."isPublic"))';
  try {
    await db.batch([
      db.prepare('INSERT INTO "AtomicGuard" ("id", "ok") SELECT ?, CASE WHEN ' + sql + ' THEN 1 ELSE 0 END').bind(guardId, ...guard.bindings, book.id, book.status, book.id, book.shareLinks.length, book.id, visibility),
      ...statements(db),
      db.prepare('DELETE FROM "AtomicGuard" WHERE "id" = ?').bind(guardId),
    ]);
  } catch (error) {
    // Only a failed snapshot guard is a conflict; do not conceal DB failures.
    if (error instanceof Error && /CHECK constraint failed.*ok/i.test(error.message)) throw conflict();
    throw error;
  }
  return d1Result();
}

export async function editBookTitle(bookId: string, title: string, locale: SupportedLocale) {
  const book = await load(bookId);
  requireFinished(book);
  if (book.shareLinks.some(link => link.isPublic)) await review(bookId, { ...textOf(book), title }, locale);
  return commit(book,
    db => [db.prepare('UPDATE "Book" SET "title" = ?, "updatedAt" = ? WHERE "id" = ?').bind(title, new Date().toISOString(), bookId)],
    tx => tx.book.update({ where: { id: bookId }, data: { title } }),
    async () => ({ title }));
}

export async function editBookPage(bookId: string, pageId: string, text: string, locale: SupportedLocale) {
  const book = await load(bookId);
  requireFinished(book);
  const page = book.pages.find(page => page.id === pageId);
  if (!page) throw new BookPublicationError(404, "book.pageNotFound");
  const content = textOf(book);
  content.pageTexts[page.pageIndex] = text;
  if (book.shareLinks.some(link => link.isPublic)) await review(bookId, content, locale);
  return commit(book,
    db => [db.prepare('UPDATE "Page" SET "text" = ? WHERE "id" = ? AND "bookId" = ?').bind(text, pageId, bookId)],
    tx => tx.page.update({ where: { id: pageId }, data: { text } }),
    async () => ({ ...page, text }));
}

export async function editBookProfile(bookId: string, profile: BookProfile | null, locale: SupportedLocale) {
  const book = await load(bookId);
  requireFinished(book);
  const profileJson = profile ? JSON.stringify(profile) : null;
  if (profile && book.shareLinks.some(link => link.isPublic)) {
    await review(bookId, { ...textOf(book), profileJson }, locale);
  }
  return commit(book,
    db => [db.prepare('UPDATE "Book" SET "profileJson" = ?, "updatedAt" = ? WHERE "id" = ?').bind(profileJson, new Date().toISOString(), bookId)],
    tx => tx.book.update({ where: { id: bookId }, data: { profileJson } }),
    async () => ({ profileJson }));
}

export async function setBookShareVisibility(bookId: string, isPublic: boolean, create: boolean, locale: SupportedLocale) {
  const book = await load(bookId);
  if (isPublic) { requireFinished(book); await review(bookId, textOf(book), locale); }
  const existing = book.shareLinks.find(link => link.isPublic) ?? book.shareLinks[0];
  const expiresAt = new Date(Date.now() + SHARE_EXPIRY_DAYS * 86400000);
  const next = existing ?? { id: createDatabaseId(), uuid: randomUUID(), bookId, isPublic: true, expiresAt, createdAt: new Date() };
  return commit(book, db => {
    if (!isPublic) return [db.prepare('UPDATE "ShareLink" SET "isPublic" = 0 WHERE "bookId" = ?').bind(bookId)];
    if (existing) return [db.prepare('UPDATE "ShareLink" SET "isPublic" = 1 WHERE "id" = ? AND "bookId" = ?').bind(existing.id, bookId)];
    if (!create) return [];
    return [db.prepare('INSERT INTO "ShareLink" ("id", "bookId", "uuid", "isPublic", "expiresAt", "createdAt") VALUES (?, ?, ?, 1, ?, ?)').bind(next.id, bookId, next.uuid, next.expiresAt.toISOString(), next.createdAt.toISOString())];
  }, async tx => {
    if (!isPublic) { await tx.shareLink.updateMany({ where: { bookId }, data: { isPublic: false } }); return null; }
    if (existing) return tx.shareLink.update({ where: { id: existing.id }, data: { isPublic: true } });
    return create ? tx.shareLink.create({ data: next }) : null;
  }, async () => isPublic && (existing || create) ? { ...next, isPublic: true } : null);
}
