import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  canEditBookById: vi.fn(),
  redirect: vi.fn(),
  notFound: vi.fn(),
  bookViewerProps: vi.fn(),
  shareDialogProps: vi.fn(),
  regenerateCardProps: vi.fn(),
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
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: mocks.notFound,
}));

vi.mock("@/components/BookViewer", () => ({
  default: (props: unknown) => {
    mocks.bookViewerProps(props);
    return React.createElement("div", {
      "data-editable": String((props as { editable?: boolean }).editable ?? false),
    });
  },
}));

vi.mock("@/components/ShareDialog", () => ({
  default: (props: unknown) => {
    mocks.shareDialogProps(props);
    return null;
  },
}));

vi.mock("@/components/RegenerateCheckoutCard", () => ({
  default: (props: unknown) => {
    mocks.regenerateCardProps(props);
    return null;
  },
}));

describe("/book/[bookId] ownership gating", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  const completedBook = {
    id: "clxbookidvalidabcde12345",
    status: "completed",
    title: "思い出の絵本",
    isLatest: true,
    illustrationStyle: "storybook",
    pages: [
      {
        id: "clxpageidvalidabcde12345",
        pageIndex: 0,
        text: "本文",
        imagePath: "/legacy/books/book_1/page-00.png",
        imageStorageKey: "books/book_1/pages/clxpageidvalidabcde12345.png",
        imageStatus: "completed",
      },
    ],
    shareLinks: [],
  };

  it("hides the page when owner cookie is missing", async () => {
    mocks.bookFindUnique.mockResolvedValue(completedBook);
    mocks.canEditBookById.mockResolvedValue(false);

    const BookPage = (await import("@/app/book/[bookId]/page")).default;
    const markup = renderToStaticMarkup(
      await BookPage({ params: Promise.resolve({ bookId: completedBook.id }) })
    );

    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(markup).not.toContain('data-editable=');
    expect(mocks.shareDialogProps).not.toHaveBeenCalled();
    expect(mocks.regenerateCardProps).not.toHaveBeenCalled();
  });

  it("renders the viewer as editable for the owner", async () => {
    mocks.bookFindUnique.mockResolvedValue(completedBook);
    mocks.canEditBookById.mockResolvedValue(true);

    const BookPage = (await import("@/app/book/[bookId]/page")).default;
    const markup = renderToStaticMarkup(
      await BookPage({ params: Promise.resolve({ bookId: completedBook.id }) })
    );

    expect(markup).toContain('data-editable="true"');
    expect(mocks.shareDialogProps).toHaveBeenCalledWith({
      bookId: completedBook.id,
      existingUuid: null,
      existingIsPublic: true,
    });
    expect(mocks.bookViewerProps).toHaveBeenCalledWith(
      expect.objectContaining({
        pages: [
          expect.objectContaining({
            imagePath: "/api/books/book_1/pages/clxpageidvalidabcde12345/image",
          }),
        ],
      })
    );
    expect(mocks.regenerateCardProps).toHaveBeenCalledWith({
      bookId: completedBook.id,
      illustrationStyle: completedBook.illustrationStyle,
    });
  });
});
