import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
// Imported once; the vi.mock calls below are hoisted above these imports.
// Re-importing per test (vi.resetModules + dynamic import) re-evaluated the
// status route's dependencies (the Stripe SDK among them) inside every test's
// 15 s budget, and under CPU load that alone took 21–31 s.
import GeneratePage from "@/app/generate/[bookId]/page";
import { GET } from "@/app/api/books/[bookId]/status/route";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  paymentFindUnique: vi.fn(),
  canEditBookById: vi.fn(),
  assertCanEditBook: vi.fn(),
  notFound: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: {
      findUnique: mocks.bookFindUnique,
    },
    payment: {
      findUnique: mocks.paymentFindUnique,
    },
  },
}));

vi.mock("@/lib/bookOwnership", () => ({
  canEditBookById: mocks.canEditBookById,
  assertCanEditBook: mocks.assertCanEditBook,
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
}));

vi.mock("@/components/GenerationProgress", () => ({
  default: () => React.createElement("div", { "data-testid": "generation-progress" }),
}));

describe("book generation access", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("hides /generate/[bookId] when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      status: "generating",
    });
    mocks.canEditBookById.mockResolvedValue(false);
    mocks.notFound.mockImplementation(() => {
      throw new Error("NEXT_NOT_FOUND");
    });
    await expect(
      GeneratePage({
        params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
      })
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a first book", { type: "initial", sourceBookId: null }, "/style-select/clxinterviewabcdefghij"],
    [
      "a regeneration",
      { type: "regenerate", sourceBookId: "clxsourcebookabcdefghijk" },
      "/book/clxsourcebookabcdefghijk",
    ],
  ])("offers the owner a way to make %s again when it fails (UX-02)", async (_label, payment, retryHref) => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      interviewId: "clxinterviewabcdefghij",
      status: "failed",
    });
    mocks.canEditBookById.mockResolvedValue(true);
    mocks.paymentFindUnique.mockResolvedValue(payment);
    const element = (await GeneratePage({
      params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
    })) as React.ReactElement<{ retryHref: string; initialStatus: string }>;

    expect(element.props.retryHref).toBe(retryHref);
    expect(element.props.initialStatus).toBe("failed");
  });

  it("returns 404 from /api/books/[bookId]/status when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
      status: "generating",
      pages: [{ pageIndex: 0, imageStatus: "generating" }],
    });
    mocks.assertCanEditBook.mockResolvedValue(false);
    const response = await GET(
      new Request("http://localhost", {
        headers: { cookie: "ehon_owner_clxbookidvalidabcde12345=invalid" },
      }),
      { params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }) }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
  });

  it("returns writing progress before pages are created", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-14T00:00:00.000Z"));
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
      status: "generating",
      createdAt: new Date("2026-05-14T00:00:00.000Z"),
      pages: [],
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data).toMatchObject({
      status: "generating",
      phase: "writing",
      totalPages: 0,
      completedPages: 0,
      progressPercent: 10,
      startedAt: "2026-05-14T00:00:00.000Z",
      pages: [],
    });
  });

  it("advances writing progress from elapsed time before pages are created", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-14T00:02:00.000Z"));
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
      status: "generating",
      createdAt: new Date("2026-05-14T00:00:00.000Z"),
      pages: [],
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data).toMatchObject({
      phase: "writing",
      progressPercent: 30,
    });
  });

  it("returns illustrating progress while images are being generated", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-14T00:05:00.000Z"));
    // Review (2026-10-29): five idle minutes is the requeue threshold, so the
    // route went on to the stalled-generation check, threw on the queue read
    // and logged [ALERT]; the test still passed. The book is alive here.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
      status: "generating",
      createdAt: new Date("2026-05-14T00:00:00.000Z"),
      generationHeartbeatAt: new Date("2026-05-14T00:04:00.000Z"),
      pages: [
        { pageIndex: 0, imageStatus: "completed" },
        { pageIndex: 1, imageStatus: "generating" },
        { pageIndex: 2, imageStatus: "pending" },
      ],
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data).toMatchObject({
      phase: "illustrating",
      totalPages: 3,
      completedPages: 1,
      activePages: 1,
      progressPercent: 30,
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("returns done progress for completed books", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
      status: "completed",
      createdAt: new Date("2026-05-14T00:00:00.000Z"),
      pages: [{ pageIndex: 0, imageStatus: "completed" }],
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data).toMatchObject({
      phase: "done",
      progressPercent: 100,
    });
  });

  it("returns failed progress without deleting the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
      status: "failed",
      createdAt: new Date("2026-05-14T00:00:00.000Z"),
      pages: [],
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ bookId: "clxbookidvalidabcde12345" }),
    });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data).toMatchObject({
      status: "failed",
      phase: "failed",
      progressPercent: 0,
    });
  });
});
