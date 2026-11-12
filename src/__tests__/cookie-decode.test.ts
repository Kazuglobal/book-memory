import { afterEach, describe, expect, it, vi } from "vitest";

// SUX-04: one cookie with a malformed percent escape (any cookie on the site,
// e.g. "discount=100%") made every owner check throw, so the API answered 500.

const mocks = vi.hoisted(() => ({
  bookFindMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { book: { findMany: mocks.bookFindMany } },
}));

const BOOK_ID = "clxbookidvalidabcde12345";

describe("owner cookies next to a malformed cookie", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns an undecodable value as written", async () => {
    const { decodeCookieValue } = await import("@/lib/cookieHeader");
    expect(decodeCookieValue("100%")).toBe("100%");
    expect(decodeCookieValue("%E0%A4%A")).toBe("%E0%A4%A");
    expect(decodeCookieValue("a%20b")).toBe("a b");
  });

  it("lists owned books instead of throwing", async () => {
    mocks.bookFindMany.mockResolvedValue([]);
    const { getOwnedBookIdsFromRequest } = await import("@/lib/bookOwnership");

    const request = new Request("http://localhost/api/books", {
      headers: { cookie: `discount=100%; ehon_owner_${BOOK_ID}=abc` },
    });

    await expect(getOwnedBookIdsFromRequest(request)).resolves.toEqual([]);
  });

  it("treats a malformed owner cookie as not the owner", async () => {
    const { assertCanEditBook } = await import("@/lib/bookOwnership");
    const { assertCanEditInterview } = await import("@/lib/interviewOwnership");
    const { assertCanManageShelf } = await import("@/lib/shelfOwnership");

    const cookie = [
      `ehon_owner_${BOOK_ID}=%E0%A4%A`,
      `ehon_interview_owner_${BOOK_ID}=%E0%A4%A`,
      `ehon_shelf_owner_${BOOK_ID}=%E0%A4%A`,
    ].join("; ");
    const request = new Request("http://localhost/", { headers: { cookie } });

    await expect(assertCanEditBook(request, BOOK_ID, "salt")).resolves.toBe(false);
    await expect(assertCanEditInterview(request, BOOK_ID, "salt")).resolves.toBe(false);
    expect(assertCanManageShelf(request, BOOK_ID, "salt")).toBe(false);
  });
});
