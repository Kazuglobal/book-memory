import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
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
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("hides /generate/[bookId] when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      status: "generating",
    });
    mocks.canEditBookById.mockResolvedValue(false);

    const GeneratePage = (await import("@/app/generate/[bookId]/page")).default;
    const markup = renderToStaticMarkup(
      await GeneratePage({ params: { bookId: "clxbookidvalidabcde12345" } })
    );

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(markup).not.toContain("data-testid=\"generation-progress\"");
  });

  it("returns 404 from /api/books/[bookId]/status when the requester does not own the book", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: "clxbookidvalidabcde12345",
      ownerTokenSalt: "salt_123",
      status: "generating",
      pages: [{ pageIndex: 0, imageStatus: "generating" }],
    });
    mocks.assertCanEditBook.mockResolvedValue(false);

    const { GET } = await import("@/app/api/books/[bookId]/status/route");
    const response = await GET(
      new Request("http://localhost", {
        headers: { cookie: "ehon_owner_clxbookidvalidabcde12345=invalid" },
      }),
      { params: { bookId: "clxbookidvalidabcde12345" } }
    );
    const json = await response.json();

    expect(response.status).toBe(404);
    expect(json).toEqual({
      success: false,
      error: "絵本が見つかりません",
    });
  });
});
