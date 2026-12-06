// i18n migration: /share/[uuid] generateMetadata resolves its copy from the
// share.meta namespace (ja default, en via setServerTestLocale).

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Metadata } from "next";

vi.mock("next-intl/server", async () =>
  (await import("@/test-utils/intlServer")).nextIntlServerMock()
);

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { shareLink: { findUnique: mocks.findUnique } },
}));

vi.mock("@/lib/bookResponse", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bookResponse")>()),
  resolveImagePath: () => "/api/books/book_1/pages/page_1/image",
  // 専用表紙があればそちら、無ければ1ページ目の画像へ寄せる（URL の形だけ見るための仮の実装）
  resolveCoverImagePath: (book: { id: string; coverStorageKey?: string | null }) =>
    book.coverStorageKey
      ? `/api/books/${book.id}/cover`
      : "/api/books/book_1/pages/page_1/image",
}));

vi.mock("@/components/ShareBookView", () => ({
  default: () => null,
}));

import { generateMetadata } from "@/app/share/[uuid]/page";
import {
  resetServerTestLocale,
  setServerTestLocale,
} from "@/test-utils/intlServer";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

function stubShareLink(coverStorageKey: string | null = null) {
  mocks.findUnique.mockResolvedValue({
    isPublic: true,
    expiresAt: new Date(Date.now() + 86_400_000),
    book: {
      id: "book_1",
      title: "なつのぼうけん",
      authorName: "花子",
      coverStorageKey,
      pages: [{ imagePath: "/x.png", imageStorageKey: null }],
    },
  });
}

async function getMetadata(): Promise<Metadata> {
  return generateMetadata({ params: Promise.resolve({ uuid: VALID_UUID }) });
}

describe("share page generateMetadata i18n", () => {
  afterEach(() => {
    resetServerTestLocale();
    vi.clearAllMocks();
  });

  it("builds Japanese description, OG title, and cover alt", async () => {
    stubShareLink();
    const metadata = await getMetadata();

    expect(metadata.description).toBe(
      "花子さんの思い出が、一冊の絵本になりました。おもいだなで読む。"
    );
    expect(metadata.openGraph?.title).toBe("なつのぼうけん — おもいだな");
    expect(metadata.openGraph?.images).toEqual([
      {
        url: "/api/books/book_1/pages/page_1/image",
        alt: "なつのぼうけんの表紙",
      },
    ]);
  });

  it("uses the dedicated cover route for OG images when the book has one", async () => {
    stubShareLink("books/book_1/cover.png");
    const metadata = await getMetadata();

    expect(metadata.openGraph?.images).toEqual([
      { url: "/api/books/book_1/cover", alt: "なつのぼうけんの表紙" },
    ]);
    expect(metadata.twitter?.images).toEqual(["/api/books/book_1/cover"]);
  });

  it("builds English metadata in the en locale", async () => {
    stubShareLink();
    setServerTestLocale("en");
    const metadata = await getMetadata();

    expect(metadata.description).toBe(
      "花子's memories became a picture book. Read it on Omoidana."
    );
    expect(metadata.openGraph?.title).toBe("なつのぼうけん — Omoidana");
  });

  it("keeps the noindex fallback when the link is private", async () => {
    mocks.findUnique.mockResolvedValue({
      isPublic: false,
      expiresAt: new Date(Date.now() + 86_400_000),
      book: { title: "x", authorName: null, pages: [] },
    });
    const metadata = await getMetadata();

    expect(metadata.description).toBeUndefined();
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
