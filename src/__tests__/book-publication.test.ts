import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn(), moderate: vi.fn(), rate: vi.fn(), getD1: vi.fn(), pageUpdate: vi.fn(), shareCreate: vi.fn(), shareUpdate: vi.fn(), shareHide: vi.fn() }));
vi.mock("@/lib/cloudflare", () => ({ getD1: mocks.getD1 }));
vi.mock("@/lib/geminiText", () => ({ moderateBookContent: mocks.moderate }));
vi.mock("@/lib/rateLimit", () => ({ checkBookPublicationRateLimit: mocks.rate }));
vi.mock("@/lib/prisma", () => {
  const tx = { book: { findUnique: mocks.findUnique, update: mocks.update }, page: { update: mocks.pageUpdate }, shareLink: { create: mocks.shareCreate, update: mocks.shareUpdate, updateMany: mocks.shareHide } };
  return { prisma: { ...tx, $transaction: (fn: (tx: unknown) => unknown) => fn(tx) } };
});

describe("D1 publication SQL executed against SQLite", () => {
  // Run the production statements, including JSON predicates, CHECK guards,
  // partial unique index and rollback. This is not a mocked SQL matcher.
  function database() {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(`
      CREATE TABLE Book (id TEXT PRIMARY KEY, title TEXT, status TEXT, updatedAt TEXT, profileJson TEXT);
      CREATE TABLE Page (id TEXT PRIMARY KEY, bookId TEXT, pageIndex INTEGER, text TEXT, UNIQUE(bookId,pageIndex));
      CREATE TABLE ShareLink (id TEXT PRIMARY KEY, bookId TEXT, uuid TEXT, isPublic INTEGER, expiresAt TEXT, createdAt TEXT);
      CREATE UNIQUE INDEX public_book ON ShareLink(bookId) WHERE isPublic=1;
      CREATE TABLE ShelfBook (id TEXT PRIMARY KEY, shelfId TEXT, bookId TEXT, createdAt TEXT, UNIQUE(shelfId,bookId));
      CREATE TABLE AtomicGuard (id TEXT PRIMARY KEY, ok INTEGER CHECK(ok=1));
      INSERT INTO Book (id,title,status,updatedAt) VALUES ('book','Original','completed','2026-01-01');
      INSERT INTO Page VALUES ('page','book',0,'Original body');
      INSERT INTO ShareLink VALUES ('link','book','uuid',1,'2126-01-01','2026-01-01');
    `);
    const db = {
      prepare: (sql: string) => ({ bind: (...bindings: unknown[]) => ({ sql, bindings }) }),
      batch: async (statements: { sql: string; bindings: unknown[] }[]) => {
        sqlite.exec("BEGIN");
        try { const result = statements.map(s => sqlite.prepare(s.sql).run(...s.bindings)); sqlite.exec("COMMIT"); return result; }
        catch (error) { sqlite.exec("ROLLBACK"); throw error; }
      },
    };
    mocks.getD1.mockReturnValue(db);
    mocks.findUnique.mockResolvedValue(snapshot());
    mocks.rate.mockResolvedValue({ allowed: true });
    mocks.moderate.mockResolvedValue({ allowed: true });
    return sqlite;
  }

  beforeEach(() => vi.resetAllMocks());

  it("stores allowed public edits and retains the public link", async () => {
    const sqlite = database();
    try {
      const { editBookPage } = await import("@/lib/bookPublication");
      await editBookPage("book", "page", "New body", "ja");
      expect(sqlite.prepare("SELECT text FROM Page").get().text).toBe("New body");
      expect(sqlite.prepare("SELECT isPublic FROM ShareLink").get().isPublic).toBe(1);
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM AtomicGuard").get().n).toBe(0);
    } finally { sqlite.close(); }
  });

  it.each(["body", "title", "profile", "visibility"])("rolls back a stale approval after concurrent %s change", async field => {
    const sqlite = database();
    try {
      mocks.moderate.mockImplementationOnce(async () => {
        if (field === "body") sqlite.exec("UPDATE Page SET text='Other body'");
        else if (field === "title") sqlite.exec("UPDATE Book SET title='Other title'");
        else if (field === "profile") sqlite.exec("UPDATE Book SET profileJson='{}'");
        else sqlite.exec("UPDATE ShareLink SET isPublic=0");
        return { allowed: true };
      });
      const { editBookTitle } = await import("@/lib/bookPublication");
      await expect(editBookTitle("book", "Stale title", "ja")).rejects.toMatchObject({ status: 409 });
      expect(sqlite.prepare("SELECT title FROM Book").get().title).not.toBe("Stale title");
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM AtomicGuard").get().n).toBe(0);
    } finally { sqlite.close(); }
  });

  it("does not auto-publish contents edited while generation review awaited", async () => {
    const sqlite = database();
    try {
      sqlite.exec("DELETE FROM ShareLink; UPDATE Page SET text='Private edit'");
      const { publishGeneratedBookD1 } = await import("@/lib/d1Atomic");
      await publishGeneratedBookD1("book", "shelf", new Date("2126-01-01"), { title: "Original", pageTexts: ["Original body"] });
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM ShareLink").get().n).toBe(0);
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM ShelfBook").get().n).toBe(0);
      expect(sqlite.prepare("SELECT status FROM Book").get().status).toBe("completed");
    } finally { sqlite.close(); }
  });

  it("auto-publishes the exact reviewed content including quotes, unicode and newlines", async () => {
    const sqlite = database();
    try {
      const text = '日本語 "quoted"\n<unsafe-looking text>\\';
      sqlite.prepare("UPDATE Page SET text=?").run(text);
      sqlite.exec("DELETE FROM ShareLink");
      const { publishGeneratedBookD1 } = await import("@/lib/d1Atomic");
      await publishGeneratedBookD1("book", "shelf", new Date("2126-01-01"), { title: "Original", pageTexts: [text] });
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM ShareLink").get().n).toBe(1);
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM ShelfBook").get().n).toBe(1);
    } finally { sqlite.close(); }
  });

  it.each([false, true])("queue finalization publishes only matching content (changed=%s)", async changed => {
    const sqlite = database();
    try {
      sqlite.exec("DELETE FROM ShareLink; UPDATE Book SET status='generating'");
      if (changed) sqlite.exec("UPDATE Book SET title='Private title'");
      const { finalizeGeneratedBookD1 } = await import("@/lib/d1Atomic");
      await finalizeGeneratedBookD1({ bookId: "book", shelfId: "shelf", status: "completed", publishToShelf: true, shareExpiresAt: new Date("2126-01-01"), reviewedContent: { title: "Original", pageTexts: ["Original body"] } });
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM ShareLink").get().n).toBe(changed ? 0 : 1);
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM ShelfBook").get().n).toBe(changed ? 0 : 1);
      expect(sqlite.prepare("SELECT status FROM Book").get().status).toBe("completed");
    } finally { sqlite.close(); }
  });

  it.each([
    { source: "public", changed: false, publishes: true },
    { source: "public", changed: true, publishes: false },
    { source: "revoked", changed: false, publishes: false },
    { source: "expired", changed: false, publishes: false },
    { source: "not on the shelf", changed: false, publishes: false },
    { source: "never shared", changed: false, publishes: false },
  ])("regeneration respects $source source sharing and reviewed content (changed=$changed)", async ({ source, changed, publishes }) => {
    const sqlite = database();
    try {
      sqlite.exec(`ALTER TABLE Book ADD COLUMN interviewId TEXT;
        ALTER TABLE Book ADD COLUMN isLatest INTEGER;
        UPDATE Book SET interviewId='interview',isLatest=0,status='generating';
        INSERT INTO Book (id,title,status,updatedAt,interviewId,isLatest) VALUES ('source','Old book','completed','2026-01-01','interview',1);
        UPDATE ShareLink SET bookId='source';
        INSERT INTO ShelfBook VALUES ('old-shelf','shelf','source','2026-01-01');`);
      if (changed) sqlite.exec("UPDATE Page SET text='Private edit'");
      if (source === "revoked") sqlite.exec("UPDATE ShareLink SET isPublic=0");
      if (source === "expired") sqlite.exec("UPDATE ShareLink SET expiresAt='2000-01-01T00:00:00.000Z'");
      if (source === "not on the shelf") sqlite.exec("DELETE FROM ShelfBook");
      if (source === "never shared") sqlite.exec("DELETE FROM ShareLink");

      const { finalizeRegeneratedBookD1 } = await import("@/lib/d1Atomic");
      await finalizeRegeneratedBookD1({ bookId: "book", sourceBookId: "source", interviewId: "interview", shelfId: "shelf", generationStatus: "completed", publishToShelf: true, shareExpiresAt: new Date("2126-01-01"), reviewedContent: { title: "Original", pageTexts: ["Original body"] } });
      expect(sqlite.prepare("SELECT COUNT(*) AS n FROM ShareLink WHERE bookId='book'").get().n).toBe(publishes ? 1 : 0);
      expect(sqlite.prepare("SELECT bookId FROM ShelfBook").get()?.bookId).toBe(
        publishes ? "book" : source === "not on the shelf" ? undefined : "source"
      );
      expect(sqlite.prepare("SELECT status,isLatest FROM Book WHERE id='book'").get()).toMatchObject({ status: "completed", isLatest: 1 });
    } finally { sqlite.close(); }
  });
});

const snapshot = (isPublic = true) => ({ id: "book", title: "Original", status: "completed", pages: [{ id: "page", pageIndex: 0, text: "Original body" }], shareLinks: [{ id: "link", uuid: "uuid", isPublic, createdAt: new Date(0), expiresAt: new Date("2126-01-01") }] });

describe("book publication boundary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getD1.mockReturnValue(null);
    mocks.findUnique.mockResolvedValue(snapshot());
    mocks.moderate.mockResolvedValue({ allowed: true });
    mocks.rate.mockResolvedValue({ allowed: true });
    mocks.update.mockResolvedValue({ title: "New title" });
    mocks.pageUpdate.mockResolvedValue({ id: "page", text: "New body" });
  });

  it("reviews the entire proposed public title and body before writing", async () => {
    const { editBookTitle, editBookPage } = await import("@/lib/bookPublication");
    await editBookTitle("book", "New title", "en");
    expect(mocks.moderate).toHaveBeenCalledWith({ title: "New title", pageTexts: ["Original body"] }, "en");
    await editBookPage("book", "page", "New body", "ja");
    expect(mocks.moderate).toHaveBeenLastCalledWith({ title: "Original", pageTexts: ["New body"] }, "ja");
  });

  it.each([false, "error"])("keeps existing public content when moderation is %s", async verdict => {
    if (verdict === "error") mocks.moderate.mockRejectedValue(new Error("provider unavailable"));
    else mocks.moderate.mockResolvedValue({ allowed: false });
    const { editBookTitle, editBookPage } = await import("@/lib/bookPublication");
    await expect(editBookTitle("book", "Blocked title", "ja")).rejects.toMatchObject({ status: verdict === false ? 403 : 503 });
    await expect(editBookPage("book", "page", "Blocked body", "ja")).rejects.toMatchObject({ status: verdict === false ? 403 : 503 });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.pageUpdate).not.toHaveBeenCalled();
  });

  it("preserves private editing without a provider call", async () => {
    mocks.findUnique.mockResolvedValue(snapshot(false));
    const { editBookPage } = await import("@/lib/bookPublication");
    await editBookPage("book", "page", "Private body", "ja");
    expect(mocks.moderate).not.toHaveBeenCalled();
    expect(mocks.pageUpdate).toHaveBeenCalled();
  });

  it("stores a private profile and reviews it when publishing the book", async () => {
    const profile = { bio: "卒業後のこと", position: "start" as const, links: { x: "https://x.com/alumni" } };
    const profileJson = JSON.stringify(profile);
    mocks.findUnique.mockResolvedValue(snapshot(false));
    const { editBookProfile, setBookShareVisibility } = await import("@/lib/bookPublication");
    await editBookProfile("book", profile, "ja");
    expect(mocks.moderate).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "book" }, data: { profileJson } });

    mocks.findUnique.mockResolvedValue({ ...snapshot(false), profileJson });
    await setBookShareVisibility("book", true, true, "ja");
    expect(mocks.moderate).toHaveBeenCalledWith({
      title: "Original", pageTexts: ["Original body"], profile: { bio: profile.bio, links: profile.links },
    }, "ja");
  });

  it("preserves a published profile when an edit is rejected and lets its owner clear it", async () => {
    mocks.moderate.mockResolvedValue({ allowed: false });
    const { editBookProfile } = await import("@/lib/bookPublication");
    await expect(editBookProfile("book", { bio: "Blocked", position: "end", links: {} }, "ja"))
      .rejects.toMatchObject({ status: 403 });
    expect(mocks.update).not.toHaveBeenCalled();
    await editBookProfile("book", null, "ja");
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: "book" }, data: { profileJson: null } });
  });

  it.each([true, false])("checks the full content for manual publication (create=%s)", async create => {
    mocks.findUnique.mockResolvedValue(snapshot(false));
    mocks.moderate.mockResolvedValue({ allowed: false });
    const { setBookShareVisibility } = await import("@/lib/bookPublication");
    await expect(setBookShareVisibility("book", true, create, "ja")).rejects.toMatchObject({ status: 403 });
    expect(mocks.shareCreate).not.toHaveBeenCalled();
    expect(mocks.shareUpdate).not.toHaveBeenCalled();
  });

  it("does not apply old approval to a changed body or visibility", async () => {
    mocks.findUnique.mockResolvedValueOnce(snapshot()).mockResolvedValueOnce({ ...snapshot(), pages: [{ id: "page", pageIndex: 0, text: "Concurrent edit" }] });
    const { editBookTitle } = await import("@/lib/bookPublication");
    await expect(editBookTitle("book", "New title", "ja")).rejects.toMatchObject({ status: 409 });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("can revoke sharing without moderation", async () => {
    const { setBookShareVisibility } = await import("@/lib/bookPublication");
    await setBookShareVisibility("book", false, false, "ja");
    expect(mocks.moderate).not.toHaveBeenCalled();
    expect(mocks.shareHide).toHaveBeenCalledWith({ where: { bookId: "book" }, data: { isPublic: false } });
  });

  it("does not call moderation or write when the review rate limit is reached", async () => {
    mocks.rate.mockResolvedValue({ allowed: false });
    const { editBookTitle } = await import("@/lib/bookPublication");
    await expect(editBookTitle("book", "New title", "ja")).rejects.toMatchObject({ status: 429 });
    expect(mocks.moderate).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("does not expose a generating book through manual publication", async () => {
    mocks.findUnique.mockResolvedValue({ ...snapshot(), status: "generating" });
    const { setBookShareVisibility } = await import("@/lib/bookPublication");
    await expect(setBookShareVisibility("book", true, true, "ja")).rejects.toMatchObject({ status: 400 });
    expect(mocks.moderate).not.toHaveBeenCalled();
  });
});
