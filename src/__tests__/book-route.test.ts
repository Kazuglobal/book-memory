import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  bookFindFirst: vi.fn(async (): Promise<{ id: string } | null> => null),
  bookUpdate: vi.fn(),
  bookDelete: vi.fn(),
  paymentFindFirst: vi.fn(async (): Promise<{ id: string } | null> => null),
  paymentUpdateMany: vi.fn(async () => ({ count: 1 })),
  pendingAssetDeletionUpsert: vi.fn(async () => ({ id: "pad_book_1" })),
  pendingAssetDeletionDeleteMany: vi.fn(async () => ({ count: 1 })),
  pendingAssetDeletionUpdateMany: vi.fn(async () => ({ count: 1 })),
  assertCanEditBook: vi.fn(),
  deleteBookAssets: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findUnique: mocks.bookFindUnique,
      findFirst: mocks.bookFindFirst,
      update: mocks.bookUpdate,
      delete: mocks.bookDelete,
    },
    payment: {
      findFirst: mocks.paymentFindFirst,
      updateMany: mocks.paymentUpdateMany,
    },
    pendingAssetDeletion: {
      upsert: mocks.pendingAssetDeletionUpsert,
      deleteMany: mocks.pendingAssetDeletionDeleteMany,
      updateMany: mocks.pendingAssetDeletionUpdateMany,
    },
    $transaction: async (fn: (tx: unknown) => unknown) =>
      fn({
        book: {
          findUnique: mocks.bookFindUnique,
          update: mocks.bookUpdate,
          delete: mocks.bookDelete,
        },
        payment: {
          updateMany: mocks.paymentUpdateMany,
        },
        pendingAssetDeletion: { upsert: mocks.pendingAssetDeletionUpsert },
      }),
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  assertCanEditBook: mocks.assertCanEditBook,
}));

vi.mock("@/lib/storage", () => ({
  bookAssetStorage: {
    deleteBookAssets: mocks.deleteBookAssets,
  },
}));

describe("book route", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 404 for failed books", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxfailedbookabcdefghij",
      status: "failed",
      pages: [],
    });

    const { GET } = await import("@/app/api/books/[bookId]/route");
    const response = await GET(new Request("http://localhost/api/books/clxfailedbookabcdefghij"), {
      params: Promise.resolve({ bookId: "clxfailedbookabcdefghij" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
  });

  it("returns 404 when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      ownerTokenSalt: "salt_123",
      status: "completed",
      pages: [],
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { GET } = await import("@/app/api/books/[bookId]/route");
    const response = await GET(new Request("http://localhost/api/books/clxcompletedbookabcdef"), {
      params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }),
    });
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
  });

  it("returns non-failed books for the owner", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      ownerTokenSalt: "salt_123",
      status: "completed",
      title: "思い出の絵本",
      illustrationStyle: "storybook",
      createdAt: new Date("2026-04-10T00:00:00.000Z"),
      authorName: "山田太郎",
      isLatest: true,
      pages: [
        {
          id: "page_1",
          pageIndex: 0,
          text: "本文",
          narration: "非公開にしたい旧フィールド",
          imagePath: "/books/book/page-1.png",
          imageStatus: "completed",
        },
      ],
    });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { GET } = await import("@/app/api/books/[bookId]/route");
    const response = await GET(new Request("http://localhost/api/books/clxcompletedbookabcdef"), {
      params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: {
        id: "clxcompletedbookabcdef",
        title: "思い出の絵本",
        illustrationStyle: "storybook",
        status: "completed",
        createdAt: "2026-04-10T00:00:00.000Z",
        authorName: "山田太郎",
        isLatest: true,
        pages: [
          {
            id: "page_1",
            pageIndex: 0,
            text: "本文",
            imagePath: null,
            imageStatus: "completed",
            imageUploaded: false,
          },
        ],
      },
    });
    expect(json.data.pages[0]).not.toHaveProperty("narration");
  });
});

describe("PATCH /api/books/[bookId] (title edit)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 404 when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ title: "新しいタイトル" }),
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.bookUpdate).not.toHaveBeenCalled();
  });

  it("conceals generating books from non-owners before status validation", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "generating",
      title: "元のタイトル",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: JSON.stringify({ title: "新しいタイトル" }),
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.bookUpdate).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid bookId", async () => {
    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "新しいタイトル" }) }),
      { params: Promise.resolve({ bookId: "invalid-id" }) }
    );
    expect(response.status).toBe(400);
  });

  it("returns 404 when book not found", async () => {
    mocks.bookFindUnique.mockResolvedValue(null);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "新しいタイトル" }) }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    expect(response.status).toBe(404);
  });

  it("returns 400 when book is generating", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "generating",
      title: "元のタイトル",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "新しいタイトル" }) }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 for empty title", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "" }) }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 for whitespace-only title", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "   " }) }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    expect(response.status).toBe(400);
  });

  it("returns 400 for malformed JSON without leaking parser details", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", {
        method: "PATCH",
        body: "{",
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "タイトルが正しくありません",
    });
    expect(mocks.bookUpdate).not.toHaveBeenCalled();
  });

  it("updates title successfully", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      status: "completed",
      title: "元のタイトル",
      pages: [],
      shareLinks: [],
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.bookUpdate.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      title: "新しいタイトル",
    });

    const { PATCH } = await import("@/app/api/books/[bookId]/route");
    const response = await PATCH(
      new Request("http://localhost", { method: "PATCH", body: JSON.stringify({ title: "新しいタイトル" }) }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.title).toBe("新しいタイトル");
  });
});

describe("DELETE /api/books/[bookId]", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 400 for invalid bookId", async () => {
    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: { origin: "http://localhost" },
      }),
      { params: Promise.resolve({ bookId: "invalid-id" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "無効なIDです",
    });
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.deleteBookAssets).not.toHaveBeenCalled();
    expect(mocks.bookDelete).not.toHaveBeenCalled();
  });

  it("rejects cross-origin delete requests before touching the database", async () => {
    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: { origin: "https://attacker.example" },
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json).toEqual({
      success: false,
      error: "不正なリクエストです",
    });
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expect(mocks.assertCanEditBook).not.toHaveBeenCalled();
    expect(mocks.deleteBookAssets).not.toHaveBeenCalled();
    expect(mocks.bookDelete).not.toHaveBeenCalled();
  });

  it("returns 404 when the book does not exist", async () => {
    mocks.bookFindUnique.mockResolvedValue(null);

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: { origin: "http://localhost" },
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.deleteBookAssets).not.toHaveBeenCalled();
    expect(mocks.bookDelete).not.toHaveBeenCalled();
  });

  it("returns 404 when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: { origin: "http://localhost" },
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
    expect(mocks.bookDelete).not.toHaveBeenCalled();
    expect(mocks.deleteBookAssets).not.toHaveBeenCalled();
  });

  // Second review (2026-10-27): deleting a book mid-generation left its paid
  // Payment with no book and no refund (the queue job just stops), and the
  // reader could then pay again.
  it("refuses to delete a book that is still being made, and the owner keeps it", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxgeneratingbookabcdef",
      ownerTokenSalt: "salt_123",
      status: "generating",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: { origin: "http://localhost" },
      }),
      { params: Promise.resolve({ bookId: "clxgeneratingbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.error).toBe("作っている途中の絵本は削除できません。できあがってから削除してください。");
    expect(mocks.deleteBookAssets).not.toHaveBeenCalled();
    expect(mocks.bookDelete).not.toHaveBeenCalled();
  });

  // Third review (2026-10-27): deleting the latest book while its new version
  // is being made fails that regeneration (it must replace the latest book),
  // which then retries and is refunded.
  it("refuses to delete the latest book while its new version is being made", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxlatestbookabcdefghij",
      interviewId: "clxinterviewabcdefghij",
      ownerTokenSalt: "salt_123",
      status: "completed",
      isLatest: true,
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.bookFindFirst.mockResolvedValueOnce({ id: "clxnewversionabcdefghij" });

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", { method: "DELETE", headers: { origin: "http://localhost" } }),
      { params: Promise.resolve({ bookId: "clxlatestbookabcdefghij" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(409);
    expect(json.error).toBe("新しい版を作っている間は、この絵本を削除できません。できあがってから削除してください。");
    expect(mocks.bookFindFirst).toHaveBeenCalledWith({
      where: { interviewId: "clxinterviewabcdefghij", isLatest: false, status: "generating" },
      select: { id: true },
    });
    expect(mocks.bookDelete).not.toHaveBeenCalled();
  });

  // The privacy policy lets owners delete a book at any time, so a partial
  // book under refund review is still deleted — but the review is joined
  // through the book, so the payment is logged for the refund runbook.
  it("still deletes a partial book under refund review, and logs its payment for the review", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxpartialbookabcdefghi",
      interviewId: "clxinterviewabcdefghij",
      ownerTokenSalt: "salt_123",
      status: "partial",
      isLatest: true,
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValueOnce({ id: "clxheldpaymentabcdefgh" });
    mocks.deleteBookAssets.mockResolvedValue(undefined);
    mocks.bookDelete.mockResolvedValue({ id: "clxpartialbookabcdefghi" });
    const alert = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", { method: "DELETE", headers: { origin: "http://localhost" } }),
      { params: Promise.resolve({ bookId: "clxpartialbookabcdefghi" }) }
    );

    expect(response.status).toBe(200);
    expect(mocks.bookDelete).toHaveBeenCalled();
    expect(mocks.paymentFindFirst).toHaveBeenCalledWith({
      // A free book took no payment, so it is never under refund review.
      where: {
        bookId: "clxpartialbookabcdefghi",
        status: "paid",
        plan: { not: "free" },
        refundReviewStatus: { not: "resolved" },
      },
      select: { id: true },
    });
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: {
        id: "clxheldpaymentabcdefgh",
        bookId: "clxpartialbookabcdefghi",
        status: "paid",
        plan: { not: "free" },
        refundReviewStatus: "none",
      },
      data: { refundReviewStatus: "required" },
    });
    expect(mocks.deleteBookAssets.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.paymentUpdateMany.mock.invocationCallOrder[0]
    );
    expect(mocks.paymentUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.bookDelete.mock.invocationCallOrder[0]
    );
    expect(alert.mock.calls.flat().join(" ")).toContain(
      "[ALERT][partial_refund_review_book_deleted] paymentId=clxheldpaymentabcdefgh"
    );
    alert.mockRestore();
  });

  it("marks refundReviewStatus=required atomically with book delete for a failed book whose payment is still paid (RR3-05)", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxfailedbookabcdefghi",
      interviewId: "clxinterviewabcdefghij",
      ownerTokenSalt: "salt_123",
      status: "failed",
      isLatest: true,
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValueOnce({ id: "clxunrefundedpaymentab" });
    mocks.deleteBookAssets.mockResolvedValue(undefined);
    mocks.bookDelete.mockResolvedValue({ id: "clxfailedbookabcdefghi" });
    const alert = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", { method: "DELETE", headers: { origin: "http://localhost" } }),
      { params: Promise.resolve({ bookId: "clxfailedbookabcdefghi" }) }
    );

    expect(response.status).toBe(200);
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: {
        id: "clxunrefundedpaymentab",
        bookId: "clxfailedbookabcdefghi",
        status: "paid",
        plan: { not: "free" },
        refundReviewStatus: "none",
      },
      data: { refundReviewStatus: "required" },
    });
    expect(mocks.deleteBookAssets.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.paymentUpdateMany.mock.invocationCallOrder[0]
    );
    expect(mocks.paymentUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.bookDelete.mock.invocationCallOrder[0]
    );
    expect(alert.mock.calls.flat().join(" ")).toContain(
      "[ALERT][failed_book_unrefunded_deleted] paymentId=clxunrefundedpaymentab"
    );
    alert.mockRestore();
  });

  it("does NOT flip refundReviewStatus to required when asset deletion fails before DB delete", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxpartialbookabcdefghi",
      interviewId: "clxinterviewabcdefghij",
      ownerTokenSalt: "salt_123",
      status: "partial",
      isLatest: true,
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.paymentFindFirst.mockResolvedValueOnce({ id: "clxheldpaymentabcdefgh" });
    mocks.deleteBookAssets.mockRejectedValueOnce(new Error("r2 unavailable"));
    const alert = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", { method: "DELETE", headers: { origin: "http://localhost" } }),
      { params: Promise.resolve({ bookId: "clxpartialbookabcdefghi" }) }
    );

    expect(response.status).toBe(500);
    expect(mocks.paymentUpdateMany).not.toHaveBeenCalled();
    expect(mocks.bookDelete).not.toHaveBeenCalled();
    expect(alert.mock.calls.flat().join(" ")).not.toContain(
      "[ALERT][partial_refund_review_book_deleted]"
    );
    alert.mockRestore();
  });

  it("deletes book assets through the storage driver before deleting the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.deleteBookAssets.mockResolvedValue(undefined);
    mocks.bookDelete.mockResolvedValue({
      id: "clxcompletedbookabcdef",
    });

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: { origin: "http://localhost" },
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { deleted: true },
    });
    expect(mocks.deleteBookAssets).toHaveBeenCalledWith("clxcompletedbookabcdef");
    expect(mocks.bookDelete).toHaveBeenCalledWith({
      where: { id: "clxcompletedbookabcdef" },
    });
    expect(mocks.deleteBookAssets.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.bookDelete.mock.invocationCallOrder[0]
    );
  });

  // Codex の再レビュー（PR #34、d1a41a8）: 削除は「画像を一括削除 → 本の行を削除」の順。
  // その間に、別のタブの写真のアップロードが保存と DB への結び付けを終えると、行だけが
  // 消えて写真がストレージに残った。行を消したあとに、もう一度まとめて消す。
  it("leaves no photo behind when an upload lands between the asset sweep and the row deletion", async () => {
    const bookId = "clxcompletedbookabcdef";
    const storage = new Set<string>([`books/${bookId}/pages/p1.png`]);
    mocks.bookFindUnique.mockResolvedValue({ id: bookId, ownerTokenSalt: "salt_123" });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.deleteBookAssets.mockImplementation(async (id: string) => {
      for (const key of [...storage]) {
        if (key.startsWith(`books/${id}/`)) storage.delete(key);
      }
    });
    mocks.bookDelete.mockImplementation(async () => {
      // 1 回目の一括削除のあと、行がまだある間に、アップロードが写真を保存して結び付けた。
      storage.add(`books/${bookId}/uploads/pages/p1.0123456789abcdef0123456789abcdef.png`);
      return { id: bookId };
    });

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", { method: "DELETE", headers: { origin: "http://localhost" } }),
      { params: Promise.resolve({ bookId }) }
    );

    expect(response.status).toBe(200);
    expect([...storage]).toEqual([]);
    // 行を消す前に 1 回（失敗したら行を残してやり直せる）、消したあとに 1 回。
    expect(mocks.deleteBookAssets).toHaveBeenCalledTimes(2);
    const [first, second] = mocks.deleteBookAssets.mock.invocationCallOrder;
    const rowDeleted = mocks.bookDelete.mock.invocationCallOrder[0];
    expect(first).toBeLessThan(rowDeleted);
    expect(second).toBeGreaterThan(rowDeleted);
  });

  it("still reports the book as deleted, and raises an alert, when the second sweep fails", async () => {
    const bookId = "clxcompletedbookabcdef";
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.bookFindUnique.mockResolvedValue({ id: bookId, ownerTokenSalt: "salt_123" });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.deleteBookAssets
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("storage down"));
    mocks.bookDelete.mockResolvedValue({ id: bookId });

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", { method: "DELETE", headers: { origin: "http://localhost" } }),
      { params: Promise.resolve({ bookId }) }
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { deleted: true } });
    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining(`[ALERT][book_asset_sweep_failed] bookId=${bookId}`),
      expect.any(Error)
    );
    expect(mocks.pendingAssetDeletionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { kind_target: { kind: "book_prefix", target: bookId } },
        create: expect.objectContaining({
          kind: "book_prefix",
          target: bookId,
        }),
      })
    );
    // Outbox reservation must be recorded in the book-deletion transaction BEFORE the second sweep runs.
    expect(mocks.pendingAssetDeletionUpsert.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.deleteBookAssets.mock.invocationCallOrder[1]
    );
    expect(mocks.pendingAssetDeletionDeleteMany).not.toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it("localizes the error to English when the NEXT_LOCALE=en cookie is set", async () => {
    mocks.bookFindUnique.mockResolvedValue(null);

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: {
          origin: "http://localhost",
          cookie: "NEXT_LOCALE=en",
        },
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "Book not found.",
    });
  });

  it("localizes the error to English when the middleware forwards x-locale: en", async () => {
    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: {
          origin: "http://localhost",
          "x-locale": "en",
        },
      }),
      { params: Promise.resolve({ bookId: "invalid-id" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json).toEqual({
      success: false,
      error: "Invalid ID.",
    });
  });

  it("returns 500 and does not delete the book when asset cleanup fails", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxcompletedbookabcdef",
      ownerTokenSalt: "salt_123",
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.deleteBookAssets.mockRejectedValue(new Error("storage delete failed"));

    const { DELETE } = await import("@/app/api/books/[bookId]/route");
    const response = await DELETE(
      new Request("http://localhost", {
        method: "DELETE",
        headers: { origin: "http://localhost" },
      }),
      { params: Promise.resolve({ bookId: "clxcompletedbookabcdef" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json).toEqual({
      success: false,
      error:
        "処理を完了できませんでした。時間をおいて再度お試しください。解決しない場合はサポートへお問い合わせください。",
    });
    expect(mocks.deleteBookAssets).toHaveBeenCalledWith("clxcompletedbookabcdef");
    expect(mocks.bookDelete).not.toHaveBeenCalled();
  });
});
