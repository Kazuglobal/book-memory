// /book の表紙の「No.」札は、棚（/shelf）と同じ本を同じ順に数えた番号にする。
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ count: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: { shelfBook: { count: mocks.count } },
}));

import { getShelfVolumeNumber } from "@/lib/shelfVolume";
import { shelfDisplayedBookWhere } from "@/lib/shelfView";

describe("shelfDisplayedBookWhere", () => {
  it("keeps only the latest, finished books with a live public link", () => {
    const now = new Date("2026-11-19T00:00:00.000Z");
    expect(shelfDisplayedBookWhere(now)).toEqual({
      isLatest: true,
      status: { in: ["completed", "partial"] },
      shareLinks: { some: { isPublic: true, expiresAt: { gt: now } } },
    });
  });
});

describe("getShelfVolumeNumber", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  const now = new Date("2026-11-19T00:00:00.000Z");
  const book = { id: "clxbookidvalidabcde12345", createdAt: new Date("2026-05-02T00:00:00.000Z") };

  it("counts the displayed books before this one, oldest first, ties broken by id", async () => {
    mocks.count.mockResolvedValue(2);

    await expect(getShelfVolumeNumber("shelf_1", book, now)).resolves.toBe(3);
    expect(mocks.count).toHaveBeenCalledWith({
      where: {
        shelfId: "shelf_1",
        book: {
          ...shelfDisplayedBookWhere(now),
          OR: [
            { createdAt: { lt: book.createdAt } },
            { createdAt: book.createdAt, id: { lt: book.id } },
          ],
        },
      },
    });
  });

  it("is No.1 for the oldest book", async () => {
    mocks.count.mockResolvedValue(0);
    await expect(getShelfVolumeNumber("shelf_1", book, now)).resolves.toBe(1);
  });

  it("does not swallow a database failure", async () => {
    mocks.count.mockRejectedValue(new Error("D1_ERROR"));
    await expect(getShelfVolumeNumber("shelf_1", book, now)).rejects.toThrow("D1_ERROR");
  });
});
