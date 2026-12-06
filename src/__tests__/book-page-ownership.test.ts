import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  canEditBookById: vi.fn(),
  redirect: vi.fn(),
  notFound: vi.fn(),
  ownerBookProps: vi.fn(),
  regenerateCardProps: vi.fn(),
  shelfReturnProps: vi.fn(),
  getShelfVolumeNumber: vi.fn(),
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

vi.mock("@/lib/shelfVolume", () => ({
  getShelfVolumeNumber: mocks.getShelfVolumeNumber,
}));

// 表紙の場面（クライアント部品）は別にテストしている。ここでは渡す値と、下に並べる
// もの（children）が描かれることだけを見る。
vi.mock("@/components/ownerBook/OwnerBookView", () => ({
  default: ({
    children,
    shelfCta,
    ...props
  }: {
    children?: React.ReactNode;
    shelfCta?: React.ReactNode;
    editable?: boolean;
  }) => {
    mocks.ownerBookProps(props);
    return React.createElement(
      "div",
      { "data-editable": String(props.editable ?? false) },
      shelfCta,
      children
    );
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
    authorName: "太郎",
    isLatest: true,
    illustrationStyle: "storybook",
    createdAt: new Date("2026-05-02T00:00:00.000Z"),
    coverStorageKey: null,
    pages: [
      {
        id: "clxpageidvalidabcde12345",
        pageIndex: 0,
        text: "本文",
        imagePath: "/legacy/books/book_1/page-00.png",
        imageStorageKey: "books/clxbookidvalidabcde12345/pages/clxpageidvalidabcde12345.png",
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
    expect(mocks.ownerBookProps).not.toHaveBeenCalled();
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
    // 共有の設定は OwnerBookView が描く（公開を切り替えたらシートが追いつくように）。
    expect(mocks.ownerBookProps).toHaveBeenCalledWith(
      expect.objectContaining({
        share: { existingUuid: null, existingIsPublic: true },
      })
    );
    expect(mocks.ownerBookProps).toHaveBeenCalledWith(
      expect.objectContaining({
        editable: true,
        pages: [
          expect.objectContaining({
            imagePath: "/api/books/clxbookidvalidabcde12345/pages/clxpageidvalidabcde12345/image",
          }),
        ],
        // 専用表紙の無い本は、棚と同じく1ページ目の絵を表紙にする。
        book: expect.objectContaining({
          id: completedBook.id,
          title: completedBook.title,
          authorName: "太郎",
          createdAt: "2026-05-02T00:00:00.000Z",
          coverImagePath: "/api/books/clxbookidvalidabcde12345/cover",
          publicShareUuid: null,
        }),
        volumeLabel: null,
        shelfName: null,
      })
    );
    expect(mocks.regenerateCardProps).toHaveBeenCalledWith({
      bookId: completedBook.id,
      illustrationStyle: completedBook.illustrationStyle,
      isFreeBook: false,
    });
    // 棚と関係ない本には本棚への導線も、巻数の札も出さない。
    expect(mocks.shelfReturnProps).not.toHaveBeenCalled();
    expect(mocks.getShelfVolumeNumber).not.toHaveBeenCalled();
  });

  it("tells the view which pictures are the owner's own photos", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      ...completedBook,
      coverStorageKey: `books/${completedBook.id}/uploads/cover.0123456789abcdef0123456789abcdef.png`,
      pages: [
        {
          ...completedBook.pages[0],
          imageStorageKey: `books/${completedBook.id}/uploads/pages/clxpageidvalidabcde12345.0123456789abcdef0123456789abcdef.png`,
        },
      ],
    });
    mocks.canEditBookById.mockResolvedValue(true);

    const BookPage = (await import("@/app/book/[bookId]/page")).default;
    renderToStaticMarkup(await BookPage({ params: Promise.resolve({ bookId: completedBook.id }) }));

    expect(mocks.ownerBookProps).toHaveBeenCalledWith(
      expect.objectContaining({
        book: expect.objectContaining({
          coverUploaded: true,
          coverImagePath: `/api/books/${completedBook.id}/cover`,
        }),
        pages: [
          expect.objectContaining({
            imageUploaded: true,
            imagePath: `/api/books/${completedBook.id}/pages/clxpageidvalidabcde12345/image`,
          }),
        ],
      })
    );
  });

  it("uses the dedicated cover when the book has one", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      ...completedBook,
      coverStorageKey: `books/${completedBook.id}/cover.png`,
    });
    mocks.canEditBookById.mockResolvedValue(true);

    const BookPage = (await import("@/app/book/[bookId]/page")).default;
    renderToStaticMarkup(await BookPage({ params: Promise.resolve({ bookId: completedBook.id }) }));

    expect(mocks.ownerBookProps).toHaveBeenCalledWith(
      expect.objectContaining({
        book: expect.objectContaining({
          coverImagePath: `/api/books/${completedBook.id}/cover`,
        }),
      })
    );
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
      mocks.getShelfVolumeNumber.mockResolvedValue(3);
      const markup = await render({
        interview: { shelf },
        shelfBooks: [{ shelfId: shelf.id }],
        shareLinks: [{ uuid: "770e8400-e29b-41d4-a716-446655440000", isPublic: true, expiresAt: new Date("2099-12-31T00:00:00.000Z") }],
      });

      expect(markup).toContain(`data-shelf="${shelf.shareUuid}"`);
      expect(mocks.shelfReturnProps).toHaveBeenCalledWith({
        shelf: { shareUuid: shelf.shareUuid, name: shelf.name },
        onShelf: true,
        prominent: true,
      });
      // 表紙の札は棚と同じ番号（3 冊目 → No.03）。棚の名前が上の帯に出る。
      expect(mocks.getShelfVolumeNumber).toHaveBeenCalledWith(
        shelf.id,
        { id: completedBook.id, createdAt: completedBook.createdAt },
        expect.any(Date)
      );
      expect(mocks.ownerBookProps).toHaveBeenCalledWith(
        expect.objectContaining({
          volumeLabel: "03",
          shelfName: shelf.name,
          book: expect.objectContaining({
            publicShareUuid: "770e8400-e29b-41d4-a716-446655440000",
          }),
        })
      );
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
      // 並んでいない本に棚の番号は付けない。
      expect(mocks.getShelfVolumeNumber).not.toHaveBeenCalled();
      expect(mocks.ownerBookProps).toHaveBeenCalledWith(
        expect.objectContaining({ volumeLabel: null })
      );
    });

    it("treats a book whose share link was made private as not displayed", async () => {
      await render({
        interview: { shelf },
        shelfBooks: [{ shelfId: shelf.id }],
        shareLinks: [{ uuid: "770e8400-e29b-41d4-a716-446655440000", isPublic: false, expiresAt: new Date("2099-12-31T00:00:00.000Z") }],
      });

      expect(mocks.shelfReturnProps).toHaveBeenCalledWith(
        expect.objectContaining({ onShelf: false })
      );
    });

    // 棚のページは期限内のリンクだけを数える。期限切れの本に No. を付けると、棚に
    // 並んでいる別の本と番号が重なる。
    it("treats a book whose public link has expired as not displayed, with no volume number", async () => {
      await render({
        interview: { shelf },
        shelfBooks: [{ shelfId: shelf.id }],
        shareLinks: [
          {
            uuid: "770e8400-e29b-41d4-a716-446655440000",
            isPublic: true,
            expiresAt: new Date("2020-01-01T00:00:00.000Z"),
          },
        ],
      });

      expect(mocks.shelfReturnProps).toHaveBeenCalledWith(
        expect.objectContaining({ onShelf: false })
      );
      expect(mocks.getShelfVolumeNumber).not.toHaveBeenCalled();
      expect(mocks.ownerBookProps).toHaveBeenCalledWith(
        expect.objectContaining({
          volumeLabel: null,
          book: expect.objectContaining({ publicShareUuid: null }),
        })
      );
    });

    it("treats an older version kept after regeneration as not displayed (10b-2)", async () => {
      await render({
        isLatest: false,
        interview: { shelf },
        shelfBooks: [{ shelfId: shelf.id }],
        shareLinks: [{ uuid: "770e8400-e29b-41d4-a716-446655440000", isPublic: true, expiresAt: new Date("2099-12-31T00:00:00.000Z") }],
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
