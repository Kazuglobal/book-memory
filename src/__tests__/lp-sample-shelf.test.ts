// LP 3D shelf queue 2026-09-28, #3: sample books shared by the CSS and 3D shelves.
import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  classRows,
  featuredBooks,
  sampleArchivePages,
  samplePages,
  toArchiveBooks,
  toShelf3DCards,
} from "@/components/lp/omoide/sampleShelf";
import { isValidIllustrationStyle } from "@/lib/validation";

const allJa = [...featuredBooks("ja"), ...classRows("ja").flatMap((row) => row.books)];
const allEn = [...featuredBooks("en"), ...classRows("en").flatMap((row) => row.books)];

describe("LP sample shelf data", () => {
  it("gives every sample book a unique id that is the same in ja and en", () => {
    const idsJa = toShelf3DCards(allJa).map((card) => card.id);
    const idsEn = toShelf3DCards(allEn).map((card) => card.id);

    expect(new Set(idsJa).size).toBe(idsJa.length);
    // Same id → same cloth colour and size in both languages.
    expect(idsEn).toEqual(idsJa);
    expect(idsJa[0]).toBe("lp-featured-nurse-dawn");
  });

  it("keeps the strings the LP i18n test relies on", () => {
    expect(classRows("ja").map((row) => row.title)).toEqual(["3年A組", "3年B組", "3年C組"]);
    expect(classRows("en").map((row) => row.title)).toEqual(["Class 3-A", "Class 3-B", "Class 3-C"]);
    expect(featuredBooks("en")[0].title).toBe("Becoming a Nurse");
  });

  it("builds shelf cards with no share link and a local cover image", () => {
    const [card] = toShelf3DCards(featuredBooks("ja"));

    expect(card).toMatchObject({
      title: "看護師になった私",
      authorName: "ユキ",
      publicShareUuid: null,
      coverImagePath: "/lp/wide/featured-nurse-dawn.webp",
    });
  });

  it("returns four local pages per book, the first one showing the cover art", () => {
    const books = featuredBooks("ja");
    const pages = samplePages("lp-featured-ramen-shop", books, "ja");

    expect(pages).toHaveLength(4);
    expect(pages.map((page) => page.index)).toEqual([0, 1, 2, 3]);
    expect(pages[0].imagePath).toBe("/lp/wide/featured-ramen-shop.webp");
    expect(pages[2].text).toContain("三代目のラーメン屋");
    expect(samplePages("lp-featured-ramen-shop", featuredBooks("en"), "en")[2].text).toContain(
      "Third-Generation Ramen"
    );
  });

  it("shares landscape cover art across languages and the first spread", async () => {
    expect(allEn.map(book => book.cover)).toEqual(allJa.map(book => book.cover));
    for (const book of toArchiveBooks(allJa)) {
      const file = book.coverImagePath!;
      const { width, height } = await sharp(path.join(process.cwd(), "public", file)).metadata();
      expect(width / height, file).toBeCloseTo(1.5, 2);
      const pages = sampleArchivePages(book.id, allJa, "ja");
      expect(pages.slice(0, 2).map(page => page.imagePath)).toEqual([file, file]);
    }
  });

  it("only points at image files that exist under public/ (never at the API)", () => {
    const paths = new Set<string>();
    for (const card of toShelf3DCards(allJa)) {
      if (card.coverImagePath) paths.add(card.coverImagePath);
      for (const page of samplePages(card.id, allJa, "ja")) {
        if (page.imagePath) paths.add(page.imagePath);
      }
    }

    for (const imagePath of paths) {
      expect(imagePath.startsWith("/api/")).toBe(false);
      expect(existsSync(path.join(process.cwd(), "public", imagePath))).toBe(true);
    }
  });

  it("builds ArchiveBook items with subtitles, valid styles, and local PageData", () => {
    const books = featuredBooks("ja");
    const archiveBooks = toArchiveBooks(books);

    expect(archiveBooks).toHaveLength(books.length);
    for (const book of archiveBooks) {
      expect(isValidIllustrationStyle(book.illustrationStyle)).toBe(true);
      expect(book.publicShareUuid).toBeNull();
      expect(book.subtitle).toBeTruthy();
    }

    const pages = sampleArchivePages(archiveBooks[0].id, books, "ja");
    expect(pages).toHaveLength(4);
    expect(pages[0]).toMatchObject({
      pageIndex: 0,
      imagePath: books[0].cover,
      imageStatus: "completed",
    });
  });
});
