import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentUpdateMany: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentUpdate: vi.fn(),
  interviewFindUnique: vi.fn(),
  bookFindUnique: vi.fn(),
  bookCreate: vi.fn(),
  bookUpdate: vi.fn(),
  bookFindFirst: vi.fn(),
  shelfBookUpsert: vi.fn(),
  transaction: vi.fn(),
  txBookFindFirst: vi.fn(),
  txBookUpdate: vi.fn(),
  txShelfBookDeleteMany: vi.fn(),
  txShelfBookUpsert: vi.fn(),
  generateBookContent: vi.fn(),
  generateBookImages: vi.fn(),
  handleGenerationFailure: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: {
      updateMany: mocks.paymentUpdateMany,
      findUnique: mocks.paymentFindUnique,
      update: mocks.paymentUpdate,
    },
    interview: {
      findUnique: mocks.interviewFindUnique,
    },
    book: {
      findUnique: mocks.bookFindUnique,
      create: mocks.bookCreate,
      update: mocks.bookUpdate,
      findFirst: mocks.bookFindFirst,
    },
    shelfBook: {
      upsert: mocks.shelfBookUpsert,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("@/lib/geminiText", () => ({
  generateBookContent: mocks.generateBookContent,
}));

vi.mock("@/lib/geminiImage", () => ({
  generateBookImages: mocks.generateBookImages,
}));

vi.mock("@/lib/refund", () => ({
  handleGenerationFailure: mocks.handleGenerationFailure,
}));

describe("processPaymentAndGenerateBook", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("copies Interview.authorName for initial generation", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      authorName: "初回ユーザー",
      shelfId: "shelf_1",
      turns: [
        { id: "t1", turnIndex: 0, role: "assistant", content: "質問" },
        { id: "t2", turnIndex: 1, role: "user", content: "回答" },
      ],
    });
    mocks.generateBookContent.mockResolvedValue({
      title: "思い出の本",
      pages: [{ text: "本文", narration: "ナレーション", imagePrompt: "prompt" }],
    });
    mocks.bookCreate.mockResolvedValue({ id: "book_new" });
    mocks.generateBookImages.mockResolvedValue(undefined);

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    const bookId = await processPaymentAndGenerateBook({
      paymentId: "pay_1",
      stripePaymentIntentId: "pi_1",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial",
    });

    expect(bookId).toBe("book_new");
    expect(mocks.bookCreate).toHaveBeenCalledWith({
      data: {
        interviewId: "clxinterviewabcdefghij",
        title: "思い出の本",
        authorName: "初回ユーザー",
        ownerTokenSalt: expect.any(String),
        isLatest: true,
        illustrationStyle: "watercolor",
        status: "generating",
        pages: {
          create: [
            {
              pageIndex: 0,
              text: "本文",
              narration: "ナレーション",
              imageStatus: "pending",
            },
          ],
        },
      },
      include: { pages: true },
    });
  });

  it("inherits authorName from the source book for regenerate", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.bookFindUnique.mockResolvedValue({
      id: "source_book",
      interviewId: "clxinterviewabcdefghij",
      authorName: "旧版ユーザー",
    });
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      authorName: "初回ユーザー",
      shelfId: "shelf_1",
      turns: [
        { id: "t1", turnIndex: 0, role: "assistant", content: "質問" },
        { id: "t2", turnIndex: 1, role: "user", content: "回答" },
      ],
    });
    mocks.generateBookContent.mockResolvedValue({
      title: "思い出の本 改訂版",
      pages: [{ text: "本文", narration: "ナレーション", imagePrompt: "prompt" }],
    });
    mocks.bookCreate.mockResolvedValue({ id: "book_regenerated" });
    mocks.generateBookImages.mockResolvedValue(undefined);

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    const bookId = await processPaymentAndGenerateBook({
      paymentId: "pay_2",
      stripePaymentIntentId: "pi_2",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "storybook",
      plan: "premium",
      pageCount: 10,
      type: "regenerate",
      sourceBookId: "source_book",
    });

    expect(bookId).toBe("book_regenerated");
    expect(mocks.bookFindUnique).toHaveBeenCalledWith({
      where: { id: "source_book" },
      select: { id: true, interviewId: true, authorName: true },
    });
    expect(mocks.bookCreate).toHaveBeenCalledWith({
      data: {
        interviewId: "clxinterviewabcdefghij",
        title: "思い出の本 改訂版",
        authorName: "旧版ユーザー",
        ownerTokenSalt: expect.any(String),
        isLatest: false,
        illustrationStyle: "storybook",
        status: "generating",
        pages: {
          create: [
            {
              pageIndex: 0,
              text: "本文",
              narration: "ナレーション",
              imageStatus: "pending",
            },
          ],
        },
      },
      include: { pages: true },
    });
  });

  it("finalizeGeneratedBook 失敗時に book.status を failed にし payment.bookId を null にロールバックする", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      authorName: "テストユーザー",
      shelfId: "shelf_1",
      turns: [{ id: "t1", turnIndex: 0, role: "assistant", content: "質問" }],
    });
    mocks.generateBookContent.mockResolvedValue({
      title: "テスト本",
      pages: [{ text: "本文", narration: "ナレーション", imagePrompt: "prompt" }],
    });
    mocks.bookCreate.mockResolvedValue({ id: "book_rollback" });
    mocks.paymentUpdate.mockResolvedValue({});
    mocks.bookUpdate.mockResolvedValue({});
    mocks.handleGenerationFailure.mockResolvedValue(undefined);

    // generateBookImages は成功 (completed) を返す
    mocks.generateBookImages.mockResolvedValue("completed");
    // finalizeGeneratedBook 内の shelfBook.upsert を失敗させる
    mocks.shelfBookUpsert.mockRejectedValue(new Error("db error in finalize"));

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    const bookId = await processPaymentAndGenerateBook({
      paymentId: "pay_rollback",
      stripePaymentIntentId: "pi_rollback",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial",
    });

    expect(bookId).toBe("book_rollback");

    // 非同期 IIFE の完了を待つ
    await vi.waitFor(
      () => {
        expect(mocks.handleGenerationFailure).toHaveBeenCalledWith("pay_rollback");
      },
      { timeout: 200 }
    );

    // ロールバック: book.status を failed に更新
    expect(mocks.bookUpdate).toHaveBeenCalledWith({
      where: { id: "book_rollback" },
      data: { status: "failed" },
    });
    // ロールバック: payment.bookId を null にリセット
    expect(mocks.paymentUpdate).toHaveBeenCalledWith({
      where: { id: "pay_rollback" },
      data: { bookId: null },
    });
  });

  it("finalizes regenerate shelf replacement in processPayment helper", async () => {
    mocks.transaction.mockImplementation(async (callback) =>
      callback({
        book: {
          findFirst: mocks.txBookFindFirst,
          update: mocks.txBookUpdate,
        },
        shelfBook: {
          deleteMany: mocks.txShelfBookDeleteMany,
          upsert: mocks.txShelfBookUpsert,
        },
      })
    );
    mocks.txBookFindFirst.mockResolvedValue({ id: "source_book" });

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_regenerated",
      interviewId: "clxinterviewabcdefghij",
      shelfId: "shelf_1",
      status: "completed",
      sourceBookId: "source_book",
    });

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.txBookFindFirst).toHaveBeenCalledWith({
      where: {
        interviewId: "clxinterviewabcdefghij",
        isLatest: true,
      },
      select: { id: true },
    });
    expect(mocks.txBookUpdate).toHaveBeenNthCalledWith(1, {
      where: { id: "source_book" },
      data: { isLatest: false },
    });
    expect(mocks.txBookUpdate).toHaveBeenNthCalledWith(2, {
      where: { id: "book_regenerated" },
      data: { isLatest: true },
    });
    expect(mocks.txShelfBookDeleteMany).toHaveBeenCalledWith({
      where: {
        shelfId: "shelf_1",
        bookId: "source_book",
      },
    });
    expect(mocks.txShelfBookUpsert).toHaveBeenCalledWith({
      where: {
        shelfId_bookId: {
          shelfId: "shelf_1",
          bookId: "book_regenerated",
        },
      },
      update: {},
      create: {
        shelfId: "shelf_1",
        bookId: "book_regenerated",
      },
    });
  });
});

describe("processPaymentAndGenerateBook - custom plan pageCount passthrough", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  async function runWithCustomPlan(pageCount: number) {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      authorName: "テスト",
      shelfId: null,
      turns: [],
    });
    mocks.generateBookContent.mockResolvedValue({
      title: "テスト絵本",
      pages: Array.from({ length: pageCount }, (_, i) => ({
        text: `テキスト${i}`,
        narration: `ナレーション${i}`,
        imagePrompt: `プロンプト${i}`,
      })),
    });
    mocks.bookCreate.mockResolvedValue({
      id: "book_custom",
      pages: [],
    });
    mocks.paymentUpdate.mockResolvedValue({});
    mocks.generateBookImages.mockResolvedValue("completed");
    mocks.shelfBookUpsert.mockResolvedValue({});

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    await processPaymentAndGenerateBook({
      paymentId: "pay_custom",
      stripePaymentIntentId: "pi_custom",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "watercolor",
      plan: "custom",
      pageCount,
      type: "initial",
      sourceBookId: null,
    });

    return mocks.generateBookContent;
  }

  it("passes pageCount=15 directly to generateBookContent for custom plan", async () => {
    const generateBookContent = await runWithCustomPlan(15);
    expect(generateBookContent).toHaveBeenCalledWith(
      expect.anything(),
      "watercolor",
      15
    );
  });

  it("passes pageCount=4 directly to generateBookContent for custom plan (min boundary)", async () => {
    const generateBookContent = await runWithCustomPlan(4);
    expect(generateBookContent).toHaveBeenCalledWith(
      expect.anything(),
      "watercolor",
      4
    );
  });

  it("passes pageCount=30 directly to generateBookContent for custom plan (max boundary)", async () => {
    const generateBookContent = await runWithCustomPlan(30);
    expect(generateBookContent).toHaveBeenCalledWith(
      expect.anything(),
      "watercolor",
      30
    );
  });
});
