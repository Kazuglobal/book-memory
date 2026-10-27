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
  shelfReturnProps: vi.fn(),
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

vi.mock("@/components/ShelfReturnLink", () => ({
  default: (props: { shelf: { shareUuid: string; name: string }; onShelf: boolean }) => {
    mocks.shelfReturnProps(props);
    return React.createElement("nav", {
      "data-shelf": props.shelf.shareUuid,
      "data-on-shelf": String(props.onShelf),
    });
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

  it("sends the owner of a failed book to the failure screen instead of a 404 (UX-02)", async () => {
    mocks.bookFindUnique.mockResolvedValue({ ...completedBook, status: "failed" });
    mocks.canEditBookById.mockResolvedValue(true);
    mocks.redirect.mockImplementation(() => {
      throw new Error("NEXT_REDIRECT");
    });

    const BookPage = (await import("@/app/book/[bookId]/page")).default;
    await expect(
      BookPage({ params: Promise.resolve({ bookId: completedBook.id }) })
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.redirect).toHaveBeenCalledWith(`/generate/${completedBook.id}`);
    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("still hides a failed book from anyone who does not own it", async () => {
    mocks.bookFindUnique.mockResolvedValue({ ...completedBook, status: "failed" });
    mocks.canEditBookById.mockResolvedValue(false);
    mocks.notFound.mockImplementation(() => {
      throw new Error("NEXT_NOT_FOUND");
    });

    const BookPage = (await import("@/app/book/[bookId]/page")).default;
    await expect(
      BookPage({ params: Promise.resolve({ bookId: completedBook.id }) })
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.redirect).not.toHaveBeenCalled();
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
    // 棚と関係ない本には本棚への導線を出さない。
    expect(mocks.shelfReturnProps).not.toHaveBeenCalled();
  });

  describe("shelf return link (F-4+)", () => {
    const shelf = {
      id: "clxshelfidvalidabcde1234",
      shareUuid: "660e8400-e29b-41d4-a716-446655440000",
      name: "3年B組 同窓会",
    };

    async function render(book: Record<string, unknown>) {
      mocks.bookFindUnique.mockResolvedValue({ ...completedBook, ...book });
      mocks.canEditBookById.mockResolvedValue(true);
      const BookPage = (await import("@/app/book/[bookId]/page")).default;
      return renderToStaticMarkup(
        await BookPage({ params: Promise.resolve({ bookId: completedBook.id }) })
      );
    }

    it("shows the shelf CTA for a book displayed on its shelf", async () => {
      const markup = await render({
        interview: { shelf },
        shelfBooks: [{ shelfId: shelf.id }],
        shareLinks: [{ uuid: "770e8400-e29b-41d4-a716-446655440000", isPublic: true }],
      });

      expect(markup).toContain(`data-shelf="${shelf.shareUuid}"`);
      expect(mocks.shelfReturnProps).toHaveBeenCalledWith({
        shelf: { shareUuid: shelf.shareUuid, name: shelf.name },
        onShelf: true,
        prominent: true,
      });
    });

    it("still links to the shelf but says the book is not displayed when moderation kept it off", async () => {
      await render({
        interview: { shelf },
        shelfBooks: [],
        shareLinks: [],
      });

      expect(mocks.shelfReturnProps).toHaveBeenCalledWith(
        expect.objectContaining({ onShelf: false })
      );
    });

    it("treats a book whose share link was made private as not displayed", async () => {
      await render({
        interview: { shelf },
        shelfBooks: [{ shelfId: shelf.id }],
        shareLinks: [{ uuid: "770e8400-e29b-41d4-a716-446655440000", isPublic: false }],
      });

      expect(mocks.shelfReturnProps).toHaveBeenCalledWith(
        expect.objectContaining({ onShelf: false })
      );
    });

    it("treats an older version kept after regeneration as not displayed (10b-2)", async () => {
      await render({
        isLatest: false,
        interview: { shelf },
        shelfBooks: [{ shelfId: shelf.id }],
        shareLinks: [{ uuid: "770e8400-e29b-41d4-a716-446655440000", isPublic: true }],
      });

      expect(mocks.shelfReturnProps).toHaveBeenCalledWith(
        expect.objectContaining({ onShelf: false })
      );
    });

    it("renders nothing for a book that did not come from a shelf", async () => {
      await render({ interview: { shelf: null }, shelfBooks: [] });
      expect(mocks.shelfReturnProps).not.toHaveBeenCalled();
    });
  });
});
