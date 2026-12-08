import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  paymentUpdateMany: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentUpdate: vi.fn(),
  interviewFindUnique: vi.fn(),
  bookFindUnique: vi.fn(),
  bookCreate: vi.fn(),
  bookUpdate: vi.fn(),
  bookUpdateMany: vi.fn(async () => ({ count: 1 })),
  pageCreateMany: vi.fn(),
  pageCount: vi.fn(async () => 0),
  bookFindFirst: vi.fn(),
  shelfBookUpsert: vi.fn(),
  shareLinkFindFirst: vi.fn(),
  shareLinkCreate: vi.fn(),
  transaction: vi.fn(),
  txBookFindFirst: vi.fn(),
  txBookFindUnique: vi.fn(),
  txBookUpdate: vi.fn(),
  txShelfBookFindFirst: vi.fn(),
  txShelfBookDeleteMany: vi.fn(),
  txShelfBookUpsert: vi.fn(),
  txShareLinkFindFirst: vi.fn(),
  txShareLinkCreate: vi.fn(),
  generateBookContent: vi.fn(),
  moderateBookContent: vi.fn(),
  generateBookImages: vi.fn(),
  enqueueBookGenerationJob: vi.fn(async () => undefined),
  // 専用表紙の生成経路（失敗しても本編の生成は止めない）
  generateBookCoverImage: vi.fn(async () => ({
    storageKey: "books/book_new/cover.png",
  })),
  readBookAnchorImage: vi.fn(async () => null),
  generateText: vi.fn(async () => "cover image prompt"),
  handleGenerationFailure: vi.fn(),
  partialRefundAllowed: vi.fn(async () => true),
  retryRefundForFailedPayment: vi.fn(),
  after: vi.fn((task: () => unknown) => {
    void task();
  }),
}));

vi.mock("next/server", () => ({
  after: mocks.after,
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
      updateMany: mocks.bookUpdateMany,
      findFirst: mocks.bookFindFirst,
    },
    page: {
      createMany: mocks.pageCreateMany,
      count: mocks.pageCount,
    },
    shelfBook: {
      upsert: mocks.shelfBookUpsert,
    },
    shareLink: {
      findFirst: mocks.shareLinkFindFirst,
      create: mocks.shareLinkCreate,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("@/lib/geminiText", () => ({
  generateBookContent: mocks.generateBookContent,
  moderateBookContent: mocks.moderateBookContent,
}));

vi.mock("@/lib/geminiImage", () => ({
  generateBookImages: mocks.generateBookImages,
  generateBookCoverImage: mocks.generateBookCoverImage,
  readBookAnchorImage: mocks.readBookAnchorImage,
}));

vi.mock("@/lib/bookGenerationQueue", () => ({
  enqueueBookGenerationJob: mocks.enqueueBookGenerationJob,
}));

vi.mock("@/lib/geminiClient", () => ({
  generateText: mocks.generateText,
}));

vi.mock("@/lib/partialRefundPolicy", () => ({
  isPartialRefundWithinLimit: mocks.partialRefundAllowed,
}));

vi.mock("@/lib/refund", () => ({
  handleGenerationFailure: mocks.handleGenerationFailure,
  retryRefundForFailedPayment: mocks.retryRefundForFailedPayment,
}));

beforeEach(() => {
  mocks.txBookFindUnique.mockResolvedValue({ title: "思い出の本", pages: [{ pageIndex: 0, text: "本文" }] });
  mocks.transaction.mockImplementation(async (callback) =>
    callback({
      payment: {
        updateMany: mocks.paymentUpdateMany,
        findUnique: mocks.paymentFindUnique,
        update: mocks.paymentUpdate,
      },
      book: {
        create: mocks.bookCreate,
        findFirst: mocks.txBookFindFirst,
        findUnique: mocks.txBookFindUnique,
        update: mocks.txBookUpdate,
        updateMany: mocks.bookUpdateMany,
      },
      shelfBook: {
        findFirst: mocks.txShelfBookFindFirst,
        deleteMany: mocks.txShelfBookDeleteMany,
        upsert: mocks.txShelfBookUpsert,
      },
      shareLink: {
        findFirst: mocks.txShareLinkFindFirst,
        create: mocks.txShareLinkCreate,
      },
    })
  );
});

describe("processPaymentAndGenerateBook", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("saves the original visual plan and uses it in later queue chunks", async () => {
    const content = {
      title: "港の思い出",
      characterSheet: "MAIN: navy coat. ART DIRECTION: matte gouache. PALETTE: navy, cream.",
      pages: Array.from({ length: 10 }, (_, index) => ({ text: `本文${index}`, imagePrompt: `Scene ${index}` })),
    };
    const job = {
      type: "generate", paymentId: "pay_1", bookId: "book_new", interviewId: "int_1",
      shelfId: null, sourceBookId: null, illustrationStyle: "watercolor", pageCount: 10,
      locale: "ja", pageStart: 0, pageEnd: 3,
    } as const;
    const book = { id: job.bookId, status: "generating", title: content.title, pages: [] };
    mocks.interviewFindUnique.mockResolvedValue({ turns: [] });
    mocks.paymentFindUnique.mockResolvedValue({ status: "paid", bookId: job.bookId, plan: "standard" });
    mocks.bookFindUnique.mockResolvedValue(book);
    mocks.bookUpdateMany.mockResolvedValue({ count: 1 });
    mocks.generateBookContent.mockResolvedValue(content);
    mocks.generateBookImages.mockResolvedValue("completed");

    const { processBookGenerationQueueJob } = await import("@/lib/processPayment");
    await processBookGenerationQueueJob(job);
    expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
      where: { id: job.bookId, status: "generating", generationContentJson: null },
      data: { generationContentJson: JSON.stringify(content) },
    });

    mocks.bookFindUnique.mockResolvedValue({
      ...book,
      generationContentJson: JSON.stringify(content),
      pages: content.pages.map(({ text }, pageIndex) => ({ text, pageIndex })),
    });
    await processBookGenerationQueueJob({ ...job, pageStart: 3, pageEnd: 6 });
    expect(mocks.generateBookContent).toHaveBeenCalledTimes(1);
    expect(mocks.generateBookImages).toHaveBeenLastCalledWith(
      job.bookId,
      content.pages.map(({ imagePrompt }, pageIndex) => ({ pageIndex, imagePrompt })),
      expect.objectContaining({ characterSheet: content.characterSheet, pageRange: { start: 3, end: 6 } })
    );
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
      pages: [{ text: "本文", imagePrompt: "prompt" }],
    });
    mocks.bookCreate.mockResolvedValue({ id: "book_new" });
    mocks.generateBookImages.mockResolvedValue("completed");
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });
    mocks.shareLinkFindFirst.mockResolvedValue(null);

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
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
      where: { id: "pay_1", status: "pending", bookId: null },
      data: { status: "paid", stripePaymentIntent: "pi_1" },
    });
    expect(mocks.after).toHaveBeenCalledTimes(1);
    expect(mocks.bookCreate).toHaveBeenCalledWith({
      data: {
        interviewId: "clxinterviewabcdefghij",
        title: "生成中の絵本",
        authorName: "初回ユーザー",
        ownerTokenSalt: expect.any(String),
        isLatest: true,
        illustrationStyle: "watercolor",
        status: "generating",
      },
    });
    expect(mocks.paymentUpdate).toHaveBeenCalledWith({
      where: { id: "pay_1" },
      data: { bookId: "book_new" },
    });
    await vi.waitFor(() => {
      expect(mocks.pageCreateMany).toHaveBeenCalledWith({
        data: [
          {
            bookId: "book_new",
            pageIndex: 0,
            text: "本文",
            imageStatus: "pending",
          },
        ],
      });
    });
    expect(mocks.txShareLinkCreate).toHaveBeenCalledWith({
      data: {
        bookId: "book_new",
        isPublic: true,
        expiresAt: expect.any(Date),
      },
    });
  });

  // Adversarial review (2026-10-27): buying again after a failed first book.
  describe("an earlier book on the same interview", () => {
    function primeInitialPurchase() {
      mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
      mocks.interviewFindUnique.mockResolvedValue({
        id: "clxinterviewabcdefghij",
        authorName: "初回ユーザー",
        shelfId: null,
        turns: [{ id: "t1", turnIndex: 0, role: "assistant", content: "質問" }],
      });
    }

    const purchase = {
      paymentId: "pay_2",
      stripePaymentIntentId: "pi_2",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial" as const,
    };

    it("steps a failed latest book down in the same transaction before creating the new book", async () => {
      primeInitialPurchase();
      mocks.bookCreate.mockResolvedValue({ id: "book_new" });
      mocks.generateBookContent.mockReturnValue(new Promise(() => undefined));

      const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
      await expect(processPaymentAndGenerateBook(purchase)).resolves.toBe("book_new");

      expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
        where: { interviewId: "clxinterviewabcdefghij", isLatest: true, status: "failed" },
        data: { isLatest: false },
      });
      expect(mocks.bookUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.bookCreate.mock.invocationCallOrder[0]
      );
    });

    it("refunds a purchase whose book can never be created instead of leaving it pending", async () => {
      primeInitialPurchase();
      // Another latest book that has not failed: the one-latest-per-interview
      // unique index rejects the new book.
      mocks.bookCreate.mockRejectedValue(Object.assign(new Error("Unique constraint"), { code: "P2002" }));
      mocks.paymentFindUnique.mockResolvedValue({ id: "pay_2", bookId: null, status: "pending" });

      const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
      await expect(processPaymentAndGenerateBook(purchase)).resolves.toBeNull();

      expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
        where: { id: "pay_2", status: "pending" },
        data: { status: "paid_generation_failed", stripePaymentIntent: "pi_2" },
      });
      expect(mocks.retryRefundForFailedPayment).toHaveBeenCalledWith("pay_2");
    });
  });

  describe("incomplete illustrations are refunded (tokusho: partial = not completed)", () => {
    // markBookGenerationFailed keys off updateMany being present, so the shared
    // book mock stays without it and only this block (whose code paths call it) gets it.
    beforeEach(async () => {
      const { prisma } = await import("@/lib/prisma");
      Object.assign(prisma.book, { updateMany: mocks.bookUpdateMany });
    });

    afterEach(async () => {
      const { prisma } = await import("@/lib/prisma");
      Reflect.deleteProperty(prisma.book, "updateMany");
    });

    async function runInitialGeneration(imageOutcome: "completed" | "partial") {
      mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
      mocks.interviewFindUnique.mockResolvedValue({
        id: "clxinterviewabcdefghij",
        authorName: "初回ユーザー",
        shelfId: null,
        turns: [
          { id: "t1", turnIndex: 0, role: "assistant", content: "質問" },
          { id: "t2", turnIndex: 1, role: "user", content: "回答" },
        ],
      });
      mocks.generateBookContent.mockResolvedValue({
        title: "思い出の本",
        pages: [{ text: "本文", imagePrompt: "prompt" }],
      });
      mocks.bookCreate.mockResolvedValue({ id: "book_new" });
      mocks.generateBookImages.mockResolvedValue(imageOutcome);
      mocks.moderateBookContent.mockResolvedValue({ allowed: true });
      mocks.shareLinkFindFirst.mockResolvedValue(null);

      const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
      await processPaymentAndGenerateBook({
        paymentId: "pay_1",
        stripePaymentIntentId: "pi_1",
        interviewId: "clxinterviewabcdefghij",
        illustrationStyle: "watercolor",
        plan: "light",
        pageCount: 4,
        type: "initial",
      });
    }

    it("refunds the payment when generation ends partial", async () => {
      await runInitialGeneration("partial");

      await vi.waitFor(() => {
        expect(mocks.handleGenerationFailure).toHaveBeenCalledWith("pay_1", {
          requireUnreviewed: true,
        });
      });
      expect(mocks.handleGenerationFailure).toHaveBeenCalledTimes(1);
    });

    it("treats a book with any non-completed page row as partial even when the last status says completed", async () => {
      mocks.pageCount.mockResolvedValueOnce(1);
      await runInitialGeneration("completed");

      await vi.waitFor(() => {
        expect(mocks.handleGenerationFailure).toHaveBeenCalledWith("pay_1", {
          requireUnreviewed: true,
        });
      });
      // Only pages that ended without an image count; a "generating" row may
      // belong to an overlapping delivery and must not trigger a refund.
      expect(mocks.pageCount).toHaveBeenCalledWith({
        where: { bookId: "book_new", imageStatus: { in: ["failed", "pending"] } },
      });
      // The downgrade is persisted, so the refunded book reads as partial.
      expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
        where: { id: "book_new", status: "completed" },
        data: { status: "partial" },
      });
    });

    it("holds partial regeneration review across duplicate and terminal queue deliveries", async () => {
      mocks.partialRefundAllowed.mockResolvedValueOnce(false);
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
        pages: [{ text: "本文", imagePrompt: "prompt" }],
      });
      mocks.bookCreate.mockResolvedValue({ id: "book_regenerated" });
      mocks.generateBookImages.mockResolvedValue("partial");
      mocks.moderateBookContent.mockResolvedValue({ allowed: true });

      const { processPaymentAndGenerateBook, processBookGenerationQueueJob, markBookGenerationFailed } = await import("@/lib/processPayment");
      await processPaymentAndGenerateBook({
        paymentId: "pay_2",
        stripePaymentIntentId: "pi_2",
        interviewId: "clxinterviewabcdefghij",
        illustrationStyle: "storybook",
        plan: "premium",
        pageCount: 10,
        type: "regenerate",
        sourceBookId: "source_book",
      });

      await vi.waitFor(() => {
        expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
          where: { id: "book_regenerated" }, data: { status: "partial" },
        });
      });
      mocks.paymentFindUnique.mockResolvedValue({ status: "paid", bookId: "book_regenerated" });
      mocks.bookFindUnique.mockResolvedValue({ id: "book_regenerated", status: "partial" });
      mocks.bookUpdateMany.mockResolvedValue({ count: 0 });
      await processBookGenerationQueueJob({
        type: "generate", paymentId: "pay_2", bookId: "book_regenerated",
        interviewId: "clxinterviewabcdefghij", illustrationStyle: "storybook", pageCount: 10,
        sourceBookId: "source_book", shelfId: null, locale: "ja",
      });
      await markBookGenerationFailed("pay_2", "book_regenerated");
      expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
      // No isLatest swap and no shelf replacement: the complete original stays.
      expect(mocks.txBookUpdate).not.toHaveBeenCalled();
      expect(mocks.txShelfBookDeleteMany).not.toHaveBeenCalled();
      expect(mocks.txShelfBookUpsert).not.toHaveBeenCalled();
    });

    it("holds the refund (book delivered, payment stays paid) and marks refundReviewStatus=required when over the limit (RR3-05)", async () => {
      mocks.partialRefundAllowed.mockResolvedValueOnce(false);
      await runInitialGeneration("partial");

      await vi.waitFor(() => {
        expect(mocks.partialRefundAllowed).toHaveBeenCalledWith("pay_1");
      });
      await vi.waitFor(() => {
        expect(mocks.generateBookCoverImage).toHaveBeenCalled();
      });
      expect(mocks.paymentUpdateMany).toHaveBeenCalledWith({
        where: { id: "pay_1", status: "paid", plan: { not: "free" }, refundReviewStatus: "none" },
        data: { refundReviewStatus: "required" },
      });
      expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
    });

    it("does not refund a fully illustrated book", async () => {
      await runInitialGeneration("completed");

      await vi.waitFor(() => {
        expect(mocks.generateBookCoverImage).toHaveBeenCalled();
      });
      expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
    });

    // 本は表紙を描いている間にもう読める。その間に持ち主が表紙へ自分の写真を入れていたら、
    // あとから描き上がった AI の表紙で上書きしない（2026-11-20）。読んでから書くのではなく、
    // 「表紙が持ち主の写真でなければ」という条件つきの 1 回の更新にする。
    it("writes the generated cover only where the owner's photo is not on the cover", async () => {
      mocks.bookUpdateMany.mockClear();
      await runInitialGeneration("completed");

      // （updateMany は生成の途中のほかの更新にも使われるので、回数ではなく中身で見る。）
      await vi.waitFor(() =>
        expect(mocks.bookUpdateMany).toHaveBeenCalledWith(
          expect.objectContaining({ data: { coverStorageKey: "books/book_new/cover.png" } })
        )
      );
      expect(mocks.bookUpdateMany).toHaveBeenCalledWith({
        where: {
          id: "book_new",
          OR: [
            { coverStorageKey: null },
            { NOT: { coverStorageKey: { startsWith: "books/book_new/uploads/" } } },
          ],
        },
        data: { coverStorageKey: "books/book_new/cover.png" },
      });
      // 鍵を書けたかどうかに関係なく、表紙の生成は「済み」にする（AI の表紙は保存してある）。
      await vi.waitFor(() =>
        expect(mocks.bookUpdate).toHaveBeenCalledWith({
          where: { id: "book_new" },
          data: { coverStatus: "completed" },
        })
      );
      // 無条件に鍵を書く更新は無い。
      for (const [args] of mocks.bookUpdate.mock.calls) {
        expect((args as { data: Record<string, unknown> }).data).not.toHaveProperty("coverStorageKey");
      }
    });

    it("keeps the delivered book when the refund call throws (the sweep retries)", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mocks.handleGenerationFailure.mockRejectedValueOnce(new Error("stripe down"));
      await runInitialGeneration("partial");

      await vi.waitFor(() => {
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining("[ALERT][partial_refund_failed]"),
          expect.any(Error)
        );
      });
      errorSpy.mockRestore();
    });
  });

  it("passes characterSheet and styleModifier through to generateBookImages", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      authorName: "初回ユーザー",
      shelfId: null,
      turns: [
        { id: "t1", turnIndex: 0, role: "assistant", content: "質問" },
        { id: "t2", turnIndex: 1, role: "user", content: "回答" },
      ],
    });
    mocks.generateBookContent.mockResolvedValue({
      title: "思い出の本",
      characterSheet: "MAIN: short black hair. PALETTE: mustard yellow",
      pages: [{ text: "本文", imagePrompt: "prompt" }],
    });
    mocks.bookCreate.mockResolvedValue({ id: "book_new" });
    mocks.generateBookImages.mockResolvedValue("completed");
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });
    mocks.shareLinkFindFirst.mockResolvedValue(null);

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    await processPaymentAndGenerateBook({
      paymentId: "pay_1",
      stripePaymentIntentId: "pi_1",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial",
    });

    await vi.waitFor(() => {
      expect(mocks.generateBookImages).toHaveBeenCalledWith(
        "book_new",
        [{ pageIndex: 0, imagePrompt: "prompt" }],
        {
          characterSheet: "MAIN: short black hair. PALETTE: mustard yellow",
          styleModifier: expect.stringContaining("watercolor"),
          // per-page generation heartbeat (generationLiveness.ts)
          onPageSettled: expect.any(Function),
        }
      );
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
      pages: [{ text: "本文", imagePrompt: "prompt" }],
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
        title: "生成中の絵本",
        authorName: "旧版ユーザー",
        ownerTokenSalt: expect.any(String),
        isLatest: false,
        illustrationStyle: "storybook",
        status: "generating",
      },
    });
    await vi.waitFor(() => {
      expect(mocks.bookUpdate).toHaveBeenCalledWith({
        where: { id: "book_regenerated" },
        data: { title: "思い出の本 改訂版" },
      });
      expect(mocks.pageCreateMany).toHaveBeenCalledWith({
        data: [
          {
            bookId: "book_regenerated",
            pageIndex: 0,
            text: "本文",
            imageStatus: "pending",
          },
        ],
      });
    });
  });

  it("finalizeGeneratedBook 失敗時に book.status を failed にし payment.bookId は保持する", async () => {
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      authorName: "テストユーザー",
      shelfId: "shelf_1",
      turns: [{ id: "t1", turnIndex: 0, role: "assistant", content: "質問" }],
    });
    mocks.generateBookContent.mockResolvedValue({
      title: "テスト本",
      pages: [{ text: "本文", imagePrompt: "prompt" }],
    });
    mocks.txBookFindUnique.mockResolvedValue({ title: "テスト本", pages: [{ pageIndex: 0, text: "本文" }] });
    mocks.bookCreate.mockResolvedValue({ id: "book_rollback" });
    mocks.paymentUpdate.mockResolvedValue({});
    mocks.bookUpdate.mockResolvedValue({});
    mocks.handleGenerationFailure.mockResolvedValue(undefined);

    // generateBookImages は成功 (completed) を返す
    mocks.generateBookImages.mockResolvedValue("completed");
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });
    // finalizeGeneratedBook 内の shelfBook.upsert を失敗させる
    mocks.txShelfBookUpsert.mockRejectedValueOnce(new Error("db error in finalize"));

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
    expect(mocks.paymentUpdate).toHaveBeenCalledWith({
      where: { id: "pay_rollback" },
      data: { bookId: "book_rollback" },
    });
    expect(
      mocks.paymentUpdate.mock.calls.some(
        ([argument]) => argument?.data?.bookId === null
      )
    ).toBe(false);
  });

  it("contains background failure cleanup errors", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
    mocks.interviewFindUnique.mockResolvedValue({
      id: "clxinterviewabcdefghij",
      authorName: "テストユーザー",
      shelfId: null,
      turns: [{ id: "t1", turnIndex: 0, role: "assistant", content: "質問" }],
    });
    mocks.generateBookContent.mockResolvedValue({
      title: "失敗テスト本",
      pages: [{ text: "本文", imagePrompt: "prompt" }],
    });
    mocks.bookCreate.mockResolvedValue({ id: "book_cleanup_failure" });
    mocks.paymentUpdate.mockResolvedValue({});
    mocks.pageCreateMany.mockResolvedValue({});
    mocks.generateBookImages.mockRejectedValue(new Error("image service down"));
    mocks.handleGenerationFailure.mockRejectedValue(new Error("refund down"));
    mocks.bookUpdate
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("status update down"));

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    const bookId = await processPaymentAndGenerateBook({
      paymentId: "pay_cleanup_failure",
      stripePaymentIntentId: "pi_cleanup_failure",
      interviewId: "clxinterviewabcdefghij",
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial",
    });

    expect(bookId).toBe("book_cleanup_failure");
    await vi.waitFor(() => {
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "[PROCESS_PAYMENT] Failed to mark generation failure:",
        expect.any(Error)
      );
    });
  });

  it("finalizes regenerate shelf replacement in processPayment helper", async () => {
    mocks.txBookFindUnique.mockResolvedValue({ title: "改訂版", pages: [{ pageIndex: 0, text: "本文" }] });
    mocks.txBookFindFirst.mockResolvedValue({ id: "source_book" });
    mocks.txShelfBookFindFirst.mockResolvedValueOnce({ id: "source_shelf_entry" });
    mocks.txShareLinkFindFirst.mockResolvedValue(null);
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_regenerated",
      interviewId: "clxinterviewabcdefghij",
      shelfId: "shelf_1",
      status: "completed",
      sourceBookId: "source_book",
      content: { title: "改訂版", pageTexts: ["本文"] },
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
    expect(mocks.txShelfBookFindFirst).toHaveBeenCalledWith({
      where: {
        shelfId: "shelf_1",
        bookId: "source_book",
        book: { shareLinks: { some: { isPublic: true, expiresAt: { gt: expect.any(Date) } } } },
      },
      select: { id: true },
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
    expect(mocks.txShareLinkCreate).toHaveBeenCalledWith({
      data: {
        bookId: "book_regenerated",
        isPublic: true,
        expiresAt: expect.any(Date),
      },
    });
  });

  it("keeps the regenerated book private when source sharing is revoked before finalization", async () => {
    mocks.txBookFindUnique.mockResolvedValue({ title: "改訂版", pages: [{ pageIndex: 0, text: "本文" }] });
    mocks.txBookFindFirst.mockResolvedValue({ id: "source_book" });
    mocks.txShelfBookFindFirst.mockResolvedValueOnce(null);
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_regenerated",
      interviewId: "clxinterviewabcdefghij",
      shelfId: "shelf_1",
      status: "completed",
      sourceBookId: "source_book",
      content: { title: "改訂版", pageTexts: ["本文"] },
    });

    expect(mocks.txBookUpdate).toHaveBeenLastCalledWith({
      where: { id: "book_regenerated" },
      data: { isLatest: true },
    });
    expect(mocks.txShelfBookDeleteMany).not.toHaveBeenCalled();
    expect(mocks.txShelfBookUpsert).not.toHaveBeenCalled();
    expect(mocks.txShareLinkCreate).not.toHaveBeenCalled();
  });

  it.each([false, true])("does not publish edited content after generation approval (regenerate=%s)", async regenerate => {
    mocks.txBookFindUnique.mockResolvedValue({ title: "Private title", pages: [{ pageIndex: 0, text: "Private body" }] });
    mocks.txBookFindFirst.mockResolvedValue({ id: "source_book" });
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });
    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_edited", interviewId: "clxinterviewabcdefghij", shelfId: "shelf_1", status: "completed",
      ...(regenerate ? { sourceBookId: "source_book" } : {}),
      content: { title: "Approved title", pageTexts: ["Approved body"] },
    });
    expect(mocks.txShelfBookDeleteMany).not.toHaveBeenCalled();
    expect(mocks.txShelfBookUpsert).not.toHaveBeenCalled();
    expect(mocks.txShareLinkCreate).not.toHaveBeenCalled();
    expect(mocks.handleGenerationFailure).not.toHaveBeenCalled();
    if (regenerate) {
      expect(mocks.txBookUpdate).toHaveBeenNthCalledWith(1, { where: { id: "source_book" }, data: { isLatest: false } });
      expect(mocks.txBookUpdate).toHaveBeenNthCalledWith(2, { where: { id: "book_edited" }, data: { isLatest: true } });
    }
  });

  it("does not auto-publish a shelf book when moderation blocks it (audit M-5)", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.moderateBookContent.mockResolvedValue({ allowed: false, reason: "攻撃的な内容" });

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_blocked",
      interviewId: "clxinterviewabcdefghij",
      shelfId: "shelf_1",
      status: "completed",
      content: { title: "タイトル", pageTexts: ["本文"] },
    });

    expect(mocks.shelfBookUpsert).not.toHaveBeenCalled();
    expect(mocks.shareLinkCreate).not.toHaveBeenCalled();
    expect(
      consoleErrorSpy.mock.calls.some(([message]) =>
        String(message).includes("[ALERT][book_moderation_blocked]")
      )
    ).toBe(true);
    consoleErrorSpy.mockRestore();
  });

  it("fails closed (no shelf publication) when moderation errors (audit M-5)", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.moderateBookContent.mockRejectedValue(new Error("gemini down"));

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_mod_error",
      interviewId: "clxinterviewabcdefghij",
      shelfId: "shelf_1",
      status: "completed",
      content: { title: "タイトル", pageTexts: ["本文"] },
    });

    expect(mocks.shelfBookUpsert).not.toHaveBeenCalled();
    expect(mocks.shareLinkCreate).not.toHaveBeenCalled();
    expect(
      consoleErrorSpy.mock.calls.some(([message]) =>
        String(message).includes("[ALERT][book_moderation_failed]")
      )
    ).toBe(true);
    consoleErrorSpy.mockRestore();
  });

  it("still swaps isLatest for regenerate when moderation blocks shelf publication", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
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
        shareLink: {
          findFirst: mocks.txShareLinkFindFirst,
          create: mocks.txShareLinkCreate,
        },
      })
    );
    mocks.txBookFindFirst.mockResolvedValue({ id: "source_book" });
    mocks.moderateBookContent.mockResolvedValue({ allowed: false, reason: "spam" });

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_regenerated",
      interviewId: "clxinterviewabcdefghij",
      shelfId: "shelf_1",
      status: "completed",
      sourceBookId: "source_book",
      content: { title: "改訂版", pageTexts: ["本文"] },
    });

    expect(mocks.txBookUpdate).toHaveBeenNthCalledWith(1, {
      where: { id: "source_book" },
      data: { isLatest: false },
    });
    expect(mocks.txBookUpdate).toHaveBeenNthCalledWith(2, {
      where: { id: "book_regenerated" },
      data: { isLatest: true },
    });
    expect(mocks.txShelfBookUpsert).not.toHaveBeenCalled();
    expect(mocks.txShareLinkCreate).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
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

    await vi.waitFor(() => {
      expect(mocks.generateBookImages).toHaveBeenCalled();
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
