import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  shareLinkFindFirst: vi.fn(),
  shareLinkCreate: vi.fn(),
  shareLinkUpdateMany: vi.fn(),
  shareLinkUpdate: vi.fn(),
  assertCanEditBook: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findUnique: mocks.bookFindUnique,
    },
    shareLink: {
      findFirst: mocks.shareLinkFindFirst,
      create: mocks.shareLinkCreate,
      updateMany: mocks.shareLinkUpdateMany,
      update: mocks.shareLinkUpdate,
    },
    $transaction: async (fn: (tx: unknown) => unknown) => fn({ book: { findUnique: mocks.bookFindUnique }, shareLink: { create: mocks.shareLinkCreate, update: mocks.shareLinkUpdate, updateMany: mocks.shareLinkUpdateMany } }),
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  assertCanEditBook: mocks.assertCanEditBook,
}));
vi.mock("@/lib/geminiText", () => ({ moderateBookContent: vi.fn(async () => ({ allowed: true })) }));
vi.mock("@/lib/rateLimit", () => ({ checkBookPublicationRateLimit: vi.fn(async () => ({ allowed: true })) }));

describe("/api/books/[bookId]/share", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 404 when a non-owner tries to create a share link", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { POST } = await import("@/app/api/books/[bookId]/share/route");
    const response = await POST(new Request("http://localhost", { method: "POST" }), {
      params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.shareLinkCreate).not.toHaveBeenCalled();
  });

  it("returns 404 when a non-owner tries to change public state", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { PATCH } = await import("@/app/api/books/[bookId]/share/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ isPublic: false }),
      }),
      {
        params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
      }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.shareLinkUpdateMany).not.toHaveBeenCalled();
  });

  it("returns 400 for malformed public-state JSON before touching the database", async () => {
    const { PATCH } = await import("@/app/api/books/[bookId]/share/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: "{",
      }),
      {
        params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
      }
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "公開設定が正しくありません",
    });
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.shareLinkUpdateMany).not.toHaveBeenCalled();
  });

  it("returns 400 for non-boolean public state", async () => {
    const { PATCH } = await import("@/app/api/books/[bookId]/share/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ isPublic: "false" }),
      }),
      {
        params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
      }
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "公開設定が正しくありません",
    });
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.shareLinkUpdateMany).not.toHaveBeenCalled();
  });

  // A-8: D1 の部分ユニーク index `ShareLink_bookId_public_key`
  // （1 冊につき公開行は 1 つまで）を再現するインメモリの ShareLink。
  describe("with the one-public-link-per-book index (A-8)", () => {
    const BOOK_ID = "clxbookidvalidabcde12345";
    type Row = { id: string; uuid: string; bookId: string; isPublic: boolean; createdAt: Date; expiresAt: Date };
    let rows: Row[];

    const assertIndex = (next: Row[]) => {
      const publicCount = next.filter((r) => r.bookId === BOOK_ID && r.isPublic).length;
      if (publicCount > 1) {
        throw new Error("UNIQUE constraint failed: ShareLink.bookId (ShareLink_bookId_public_key)");
      }
    };
    const matches = (row: Row, where: Record<string, unknown>) =>
      Object.entries(where).every(([key, value]) => {
        if (key === "id" && value && typeof value === "object" && "not" in value) {
          return row.id !== (value as { not: string }).not;
        }
        return row[key as keyof Row] === value;
      });

    function installStore(initial: Row[]) {
      rows = initial.map((r) => ({ ...r }));
      mocks.bookFindUnique.mockImplementation(async () => ({ id: BOOK_ID, ownerTokenSalt: "salt", title: "Title", status: "completed", pages: [{ id: "page", pageIndex: 0, text: "Body" }], shareLinks: [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()) }));
      mocks.assertCanEditBook.mockResolvedValue(true);
      mocks.shareLinkFindFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
        [...rows]
          .filter((r) => matches(r, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
      );
      mocks.shareLinkUpdate.mockImplementation(
        async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
          const next = rows.map((r) => (r.id === where.id ? { ...r, ...data } : r));
          assertIndex(next);
          rows = next;
          return next.find((r) => r.id === where.id);
        }
      );
      mocks.shareLinkUpdateMany.mockImplementation(
        async ({ where, data }: { where: Record<string, unknown>; data: Partial<Row> }) => {
          const next = rows.map((r) => (matches(r, where) ? { ...r, ...data } : r));
          assertIndex(next);
          const count = rows.filter((r) => matches(r, where)).length;
          rows = next;
          return { count };
        }
      );
    }

    const row = (id: string, isPublic: boolean, minute: number): Row => ({
      id,
      uuid: `${id}-uuid`,
      bookId: BOOK_ID,
      isPublic,
      createdAt: new Date(Date.UTC(2026, 8, 27, 0, minute)),
      expiresAt: new Date("2126-01-01T00:00:00.000Z"),
    });

    async function patch(isPublic: boolean) {
      const { PATCH } = await import("@/app/api/books/[bookId]/share/route");
      return PATCH(
        new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ isPublic }) }),
        { params: Promise.resolve({ bookId: BOOK_ID }) }
      );
    }

    it("re-publishes after private → shelf-publish → private without violating the index", async () => {
      // 非公開のリンク A が残ったまま、棚への公開で公開リンク B が追加された本。
      installStore([row("link_a", false, 0), row("link_b", true, 1)]);
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      expect((await patch(false)).status).toBe(200);
      expect(rows.every((r) => !r.isPublic)).toBe(true);

      const response = await patch(true);
      errorSpy.mockRestore();

      expect(response.status).toBe(200);
      expect(rows.filter((r) => r.isPublic).map((r) => r.id)).toEqual(["link_b"]);
    });

    it("keeps the already-public link when publishing again", async () => {
      installStore([row("link_a", true, 0), row("link_b", false, 1)]);

      expect((await patch(true)).status).toBe(200);
      expect(rows.filter((r) => r.isPublic).map((r) => r.id)).toEqual(["link_a"]);
    });

    it("POST returns the public link even when a newer private one exists", async () => {
      installStore([row("link_a", true, 0), row("link_b", false, 1)]);

      const { POST } = await import("@/app/api/books/[bookId]/share/route");
      const response = await POST(new Request("http://localhost", { method: "POST" }), {
        params: Promise.resolve({ bookId: BOOK_ID }),
      });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.data.uuid).toBe("link_a-uuid");
      expect(rows.filter((r) => r.isPublic).map((r) => r.id)).toEqual(["link_a"]);
      expect(mocks.shareLinkCreate).not.toHaveBeenCalled();
    });

    it("rejects a stale approval when concurrent shelf publication changes the links", async () => {
      installStore([row("link_a", false, 0)]);
      // 読んだ直後に、棚への自動公開が公開リンク B を入れる。
      const original = mocks.bookFindUnique.getMockImplementation()!;
      let reads = 0;
      mocks.bookFindUnique.mockImplementation(async (...args) => {
        if (++reads === 3) rows = [...rows, row("link_b", true, 1)];
        return original(...args);
      });

      const { POST } = await import("@/app/api/books/[bookId]/share/route");
      const response = await POST(new Request("http://localhost", { method: "POST" }), {
        params: Promise.resolve({ bookId: BOOK_ID }),
      });
      const json = await response.json();

      expect(response.status).toBe(409);
      expect(json.success).toBe(false);
      expect(rows.filter(r => r.isPublic).map(r => r.id)).toEqual(["link_b"]);
    });

    it("still fails when the update fails and no public link exists", async () => {
      installStore([row("link_a", false, 0)]);
      mocks.shareLinkUpdate.mockRejectedValueOnce(new Error("D1 unavailable"));
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      expect((await patch(true)).status).toBe(500);
      errorSpy.mockRestore();
    });

    it("POST re-publishes only the newest link when all are private", async () => {
      installStore([row("link_a", false, 0), row("link_b", false, 1)]);

      const { POST } = await import("@/app/api/books/[bookId]/share/route");
      const response = await POST(new Request("http://localhost", { method: "POST" }), {
        params: Promise.resolve({ bookId: BOOK_ID }),
      });
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.data.uuid).toBe("link_b-uuid");
      expect(rows.filter((r) => r.isPublic).map((r) => r.id)).toEqual(["link_b"]);
    });
  });
});
