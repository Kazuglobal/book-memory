// @vitest-environment happy-dom
// BookCard i18n: the card renders the shipped ja catalog strings by default,
// and the en catalog under the en locale (i18n migration smoke tests).

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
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

    expect(screen.getByText("おもいでえほん")).toBeTruthy();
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

    expect(screen.getByText("Omoide Ehon")).toBeTruthy();
    expect(screen.getByText("By 山田太郎")).toBeTruthy();
    expect(screen.getByText("Watercolor")).toBeTruthy();
    expect(screen.getByText("Delete")).toBeTruthy();
  });
});
