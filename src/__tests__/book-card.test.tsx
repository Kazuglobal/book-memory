// @vitest-environment happy-dom
// BookCard i18n: the card renders the shipped ja catalog strings by default,
// and the en catalog under the en locale (i18n migration smoke tests).

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test-utils/intl";
import BookCard from "@/components/BookCard";
import type { BookSummary } from "@/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const baseBook: BookSummary = {
  id: "clxbookcardabcdefghijk12",
  title: "思い出の絵本",
  authorName: "山田太郎",
  isLatest: true,
  illustrationStyle: "watercolor",
  status: "completed",
  createdAt: "2026-04-22T00:00:00.000Z",
  coverImagePath: null,
  likeCount: 0,
  commentCount: 0,
};

describe("BookCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the shipped Japanese card copy by default", () => {
    renderWithIntl(<BookCard book={baseBook} />);

    expect(screen.getByText("おもいだな")).toBeTruthy();
    expect(screen.getByText("作者: 山田太郎")).toBeTruthy();
    expect(screen.getByText("水彩画")).toBeTruthy();
    expect(screen.getByText("削除")).toBeTruthy();
  });

  it("shows the Japanese generating badge while the book is being created", () => {
    renderWithIntl(<BookCard book={{ ...baseBook, status: "generating" }} />);

    expect(screen.getByText("✨ 作成中...")).toBeTruthy();
  });

  it("renders English card copy under the en locale", () => {
    renderWithIntl(<BookCard book={baseBook} />, { locale: "en" });

    expect(screen.getByText("Omoidana")).toBeTruthy();
    expect(screen.getByText("By 山田太郎")).toBeTruthy();
    expect(screen.getByText("Watercolor")).toBeTruthy();
    expect(screen.getByText("Delete")).toBeTruthy();
  });

  // UX-05: the card used to be a click-only <div>; the only control a keyboard
  // or screen-reader user could reach was "削除".
  it("is a real link to the book, with delete kept outside it", () => {
    renderWithIntl(<BookCard book={baseBook} />);

    const link = screen.getByRole("link", { name: /思い出の絵本/ });
    expect(link.getAttribute("href")).toBe(`/book/${baseBook.id}`);
    expect(link.contains(screen.getByRole("button", { name: "削除" }))).toBe(false);
  });

  it("sends a generating book to its progress screen", () => {
    renderWithIntl(<BookCard book={{ ...baseBook, status: "generating" }} />);
    expect(screen.getByRole("link", { name: /思い出の絵本/ }).getAttribute("href")).toBe(
      `/generate/${baseBook.id}`
    );
  });

  // The API refuses it (a paid book mid-generation would lose its payment).
  it("offers no delete while the book is being made", () => {
    renderWithIntl(<BookCard book={{ ...baseBook, status: "generating" }} />);
    expect(screen.queryByRole("button", { name: "削除" })).toBeNull();
  });

  it("lists a failed book with a way to make it again", () => {
    renderWithIntl(<BookCard book={{ ...baseBook, status: "failed" }} />);
    expect(screen.getByText("生成に失敗しました。開くと、もう一度作れます。")).toBeTruthy();
    expect(screen.getByRole("link", { name: /思い出の絵本/ }).getAttribute("href")).toBe(
      `/generate/${baseBook.id}`
    );
  });

  it("explains deletion and lets the owner cancel without calling the API", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderWithIntl(<BookCard book={baseBook} />);
    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    expect(screen.getByText(/購入済みの絵本と画像も消え/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("keeps the book card in place when deletion fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
    renderWithIntl(<BookCard book={baseBook} />);
    fireEvent.click(screen.getByRole("button", { name: "削除" }));
    fireEvent.click(screen.getByRole("group", { name: "削除" }).querySelector("button") as HTMLButtonElement);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("削除できませんでした"));
    expect(screen.getByRole("heading", { name: "思い出の絵本", level: 3 })).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
