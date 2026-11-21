// D3: processPaymentAndGenerateBook の locale 対応
// - locale="en": プレースホルダタイトルが英語になり、generateBookContent へ
//   第4引数として locale が渡る
// - locale 省略（ja 既定）: タイトル「生成中の絵本」・3引数呼び出しのまま
//   （バイト単位で従来と同一の挙動）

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
  bookFindFirst: vi.fn(),
  shelfBookUpsert: vi.fn(),
  shareLinkFindFirst: vi.fn(),
  shareLinkCreate: vi.fn(),
  transaction: vi.fn(),
  generateBookContent: vi.fn(),
  moderateBookContent: vi.fn(),
  generateBookImages: vi.fn(),
  // 専用表紙の生成経路（失敗しても本編の生成は止めない）
  generateBookCoverImage: vi.fn(async () => ({
    storageKey: "books/book_locale/cover.png",
  })),
  readBookAnchorImage: vi.fn(async () => null),
  generateText: vi.fn(async () => "cover image prompt"),
  handleGenerationFailure: vi.fn(),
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
      // All illustrations generated: no incomplete page rows.
      count: vi.fn(async () => 0),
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

vi.mock("@/lib/geminiClient", () => ({
  generateText: mocks.generateText,
}));

vi.mock("@/lib/refund", () => ({
  handleGenerationFailure: mocks.handleGenerationFailure,
  retryRefundForFailedPayment: mocks.retryRefundForFailedPayment,
}));

beforeEach(() => {
  mocks.transaction.mockImplementation(async (callback) =>
    callback({
      payment: {
        updateMany: mocks.paymentUpdateMany,
        findUnique: mocks.paymentFindUnique,
        update: mocks.paymentUpdate,
      },
      book: {
        create: mocks.bookCreate,
        // An initial claim first steps a failed latest book down.
        updateMany: async () => ({ count: 0 }),
        findUnique: async () => {
          const content = mocks.moderateBookContent.mock.calls.at(-1)?.[0];
          return { title: content.title, pages: content.pageTexts.map((text: string, pageIndex: number) => ({ text, pageIndex })) };
        },
      },
      shelfBook: { upsert: mocks.shelfBookUpsert },
      shareLink: { findFirst: mocks.shareLinkFindFirst, create: mocks.shareLinkCreate },
    })
  );
});

const INTERVIEW_ID = "clxinterviewabcdefghij";

function setupHappyPath() {
  mocks.paymentUpdateMany.mockResolvedValue({ count: 1 });
  mocks.interviewFindUnique.mockResolvedValue({
    id: INTERVIEW_ID,
    authorName: "テストユーザー",
    shelfId: null,
    turns: [
      { id: "t1", turnIndex: 0, role: "assistant", content: "質問" },
      { id: "t2", turnIndex: 1, role: "user", content: "回答" },
    ],
  });
  mocks.generateBookContent.mockResolvedValue({
    title: "できあがった絵本",
    pages: [{ text: "本文", imagePrompt: "prompt" }],
  });
  mocks.bookCreate.mockResolvedValue({ id: "book_locale" });
  mocks.paymentUpdate.mockResolvedValue({});
  mocks.generateBookImages.mockResolvedValue("completed");
}

describe("processPaymentAndGenerateBook: locale (D3)", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("uses the English placeholder title and passes locale to generateBookContent for locale='en'", async () => {
    setupHappyPath();

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    const bookId = await processPaymentAndGenerateBook({
      paymentId: "pay_en",
      stripePaymentIntentId: "pi_en",
      interviewId: INTERVIEW_ID,
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial",
      locale: "en",
    });

    expect(bookId).toBe("book_locale");
    expect(mocks.bookCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: "Your book in progress",
      }),
    });
    await vi.waitFor(() => {
      expect(mocks.generateBookContent).toHaveBeenCalledWith(
        expect.anything(),
        "watercolor",
        4,
        "en"
      );
    });
  });

  it("keeps the ja placeholder title and the 3-argument call when locale is omitted", async () => {
    setupHappyPath();

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    const bookId = await processPaymentAndGenerateBook({
      paymentId: "pay_ja",
      stripePaymentIntentId: "pi_ja",
      interviewId: INTERVIEW_ID,
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial",
    });

    expect(bookId).toBe("book_locale");
    expect(mocks.bookCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: "生成中の絵本",
      }),
    });
    await vi.waitFor(() => {
      // 3引数のまま（第4引数なし）= 従来とバイト単位で同一の呼び出し
      expect(mocks.generateBookContent).toHaveBeenCalledWith(
        expect.anything(),
        "watercolor",
        4
      );
    });
    expect(mocks.generateBookContent.mock.calls[0]).toHaveLength(3);
  });

  it("keeps the ja placeholder title and the 3-argument call when locale='ja' is passed explicitly", async () => {
    setupHappyPath();

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    await processPaymentAndGenerateBook({
      paymentId: "pay_ja_explicit",
      stripePaymentIntentId: "pi_ja_explicit",
      interviewId: INTERVIEW_ID,
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial",
      locale: "ja",
    });

    expect(mocks.bookCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: "生成中の絵本",
      }),
    });
    await vi.waitFor(() => {
      expect(mocks.generateBookContent).toHaveBeenCalledWith(
        expect.anything(),
        "watercolor",
        4
      );
    });
    expect(mocks.generateBookContent.mock.calls[0]).toHaveLength(3);
  });
});

// moderation locale: finalizeGeneratedBook → canPublishToShelf → moderateBookContent
// - locale="en": moderateBookContent へ第2引数として locale が渡る
// - locale 省略（ja 既定）: 1引数呼び出しのまま（バイト単位で従来と同一の挙動）
describe("finalizeGeneratedBook: moderation locale", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("passes locale to moderateBookContent for locale='en'", async () => {
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });
    mocks.shareLinkFindFirst.mockResolvedValue({ id: "share_1" });

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_mod_en",
      interviewId: INTERVIEW_ID,
      shelfId: "shelf_1",
      status: "completed",
      content: { title: "A New Chapter", pageTexts: ["Page one text"] },
      locale: "en",
    });

    expect(mocks.moderateBookContent).toHaveBeenCalledWith(
      { title: "A New Chapter", pageTexts: ["Page one text"] },
      "en"
    );
    expect(mocks.shelfBookUpsert).toHaveBeenCalled();
  });

  it("keeps the 1-argument moderateBookContent call when locale is omitted", async () => {
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });
    mocks.shareLinkFindFirst.mockResolvedValue({ id: "share_1" });

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_mod_ja",
      interviewId: INTERVIEW_ID,
      shelfId: "shelf_1",
      status: "completed",
      content: { title: "タイトル", pageTexts: ["本文"] },
    });

    expect(mocks.moderateBookContent).toHaveBeenCalledWith({
      title: "タイトル",
      pageTexts: ["本文"],
    });
    expect(mocks.moderateBookContent.mock.calls[0]).toHaveLength(1);
  });

  it("keeps the 1-argument moderateBookContent call when locale='ja' is passed explicitly", async () => {
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });
    mocks.shareLinkFindFirst.mockResolvedValue({ id: "share_1" });

    const { finalizeGeneratedBook } = await import("@/lib/processPayment");
    await finalizeGeneratedBook({
      bookId: "book_mod_ja_explicit",
      interviewId: INTERVIEW_ID,
      shelfId: "shelf_1",
      status: "completed",
      content: { title: "タイトル", pageTexts: ["本文"] },
      locale: "ja",
    });

    expect(mocks.moderateBookContent.mock.calls[0]).toHaveLength(1);
  });

  it("threads locale from processPaymentAndGenerateBook to the moderation gate (en, shelf book)", async () => {
    setupHappyPath();
    mocks.interviewFindUnique.mockResolvedValue({
      id: INTERVIEW_ID,
      authorName: "Test User",
      shelfId: "shelf_1",
      turns: [
        { id: "t1", turnIndex: 0, role: "assistant", content: "Question" },
        { id: "t2", turnIndex: 1, role: "user", content: "Answer" },
      ],
    });
    mocks.moderateBookContent.mockResolvedValue({ allowed: true });
    mocks.shareLinkFindFirst.mockResolvedValue({ id: "share_1" });

    const { processPaymentAndGenerateBook } = await import("@/lib/processPayment");
    await processPaymentAndGenerateBook({
      paymentId: "pay_en_shelf",
      stripePaymentIntentId: "pi_en_shelf",
      interviewId: INTERVIEW_ID,
      illustrationStyle: "watercolor",
      plan: "light",
      pageCount: 4,
      type: "initial",
      locale: "en",
    });

    await vi.waitFor(() => {
      expect(mocks.moderateBookContent).toHaveBeenCalledWith(
        { title: "できあがった絵本", pageTexts: ["本文"] },
        "en"
      );
    });
  });
});
