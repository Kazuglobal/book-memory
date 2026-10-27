// @vitest-environment happy-dom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import ShelfBookGrid from "@/components/ShelfBookGrid";
import { renderWithIntl } from "@/test-utils/intl";

const fetchMock = vi.hoisted(() => vi.fn());
vi.stubGlobal("fetch", fetchMock);

const SHELF_ID = "clxshelfidvalidabcde1234";

function makeBook(id: string) {
  return {
    id,
    title: `絵本${id}`,
    authorName: "山田太郎",
    isLatest: true,
    illustrationStyle: "storybook" as const,
    status: "completed" as const,
    createdAt: "2026-04-10T00:00:00.000Z",
    coverImagePath: null,
    likeCount: 0,
    commentCount: 0,
    publicShareUuid: `share-${id}`,
  };
}

describe("ShelfBookGrid — remove book interaction", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  // UX-12: the organizer's remove button sat inside the card's <a>, which is
  // invalid HTML and makes the button unreachable on its own.
  it("keeps the remove button outside the link to the book", () => {
    renderWithIntl(
      React.createElement(ShelfBookGrid, {
        shelfName: "同期会 2026",
        books: [makeBook("book_9")],
        isOwner: true,
        shelfId: SHELF_ID,
      })
    );

    const link = screen.getByRole("link", { name: /絵本book_9/ });
    expect(link.contains(screen.getByTestId("remove-book-book_9"))).toBe(false);
    expect(link.querySelector("button")).toBeNull();
  });

  it("calls DELETE /api/shelves/{shelfId}/books/{bookId} when remove button is clicked", async () => {
    fetchMock.mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, data: { removed: true } }),
    });

    renderWithIntl(
      React.createElement(ShelfBookGrid, {
        shelfName: "同期会 2026",
        books: [makeBook("book_1")],
        isOwner: true,
        shelfId: SHELF_ID,
      })
    );

    fireEvent.click(screen.getByTestId("remove-book-book_1"));
    fireEvent.click(screen.getByTestId("remove-book-confirm-book_1"));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/shelves/${SHELF_ID}/books/book_1`,
        expect.objectContaining({ method: "DELETE" })
      );
    });
  });

  it("hides the card after successful deletion", async () => {
    fetchMock.mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, data: { removed: true } }),
    });

    renderWithIntl(
      React.createElement(ShelfBookGrid, {
        shelfName: "同期会 2026",
        books: [makeBook("book_2")],
        isOwner: true,
        shelfId: SHELF_ID,
      })
    );

    expect(screen.getAllByText("絵本book_2").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId("remove-book-book_2"));
    fireEvent.click(screen.getByTestId("remove-book-confirm-book_2"));

    await waitFor(() => {
      expect(screen.queryAllByText("絵本book_2")).toHaveLength(0);
    });
  });

  it("asks for confirmation first and does not call the API on the first click", () => {
    renderWithIntl(
      React.createElement(ShelfBookGrid, {
        shelfName: "同期会 2026",
        books: [makeBook("book_3")],
        isOwner: true,
        shelfId: SHELF_ID,
      })
    );

    fireEvent.click(screen.getByTestId("remove-book-book_3"));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      screen.getByText("山田太郎さんの絵本『絵本book_3』を本棚から外しますか？")
    ).toBeTruthy();
  });

  it("does nothing when the confirmation is cancelled", () => {
    renderWithIntl(
      React.createElement(ShelfBookGrid, {
        shelfName: "同期会 2026",
        books: [makeBook("book_4")],
        isOwner: true,
        shelfId: SHELF_ID,
      })
    );

    fireEvent.click(screen.getByTestId("remove-book-book_4"));
    fireEvent.click(screen.getByTestId("remove-book-cancel-book_4"));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("remove-book-book_4")).toBeTruthy();
    expect(screen.getAllByText("絵本book_4").length).toBeGreaterThan(0);
  });
});
