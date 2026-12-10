import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findBook: vi.fn(), ownsBook: vi.fn(), editProfile: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { book: { findUnique: mocks.findBook } } }));
vi.mock("@/lib/bookOwnership", () => ({ assertCanEditBook: mocks.ownsBook }));
vi.mock("@/lib/bookPublication", () => ({
  editBookProfile: mocks.editProfile,
  bookPublicationErrorResponse: () => null,
}));

const bookId = "clxbookidvalidabcde12345";
const profile = {
  bio: " 卒業後は仙台へ。\n今は写真が趣味です。 ",
  position: "start",
  links: {
    facebook: "https://www.facebook.com/taro",
    instagram: "https://www.instagram.com/taro/",
    tiktok: "https://www.tiktok.com/@taro",
    linkedin: "https://www.linkedin.com/in/taro/",
    x: "https://x.com/taro",
  },
};

async function save(body: unknown) {
  const { PATCH } = await import("@/app/api/books/[bookId]/profile/route");
  return PATCH(new Request(`http://localhost/api/books/${bookId}/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Origin: "http://localhost" },
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ bookId }) });
}

describe("book profile updates", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.findBook.mockResolvedValue({ ownerTokenSalt: "salt" });
    mocks.ownsBook.mockResolvedValue(true);
  });

  it("stores an owned profile and all five social links", async () => {
    const response = await save(profile);
    const expected = { ...profile, bio: profile.bio.trim() };
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { profile: expected } });
    expect(mocks.editProfile).toHaveBeenCalledWith(bookId, expected, "ja");
  });

  it("does not write for a visitor without the owner cookie", async () => {
    mocks.ownsBook.mockResolvedValue(false);
    expect((await save(profile)).status).toBe(404);
    expect(mocks.editProfile).not.toHaveBeenCalled();
  });

  it.each(["http://x.com/taro", "https://x.com.example.org/taro", "https://x.com@evil.example/taro", "javascript:alert(1)"])(
    "rejects %s before persisting the profile", async (url) => {
      expect((await save({ ...profile, links: { x: url } })).status).toBe(400);
      expect(mocks.editProfile).not.toHaveBeenCalled();
    },
  );

  it("clears a profile if the owner removes all content", async () => {
    const response = await save({ bio: "  ", position: "end", links: { x: "" } });
    expect(await response.json()).toEqual({ success: true, data: { profile: null } });
    expect(mocks.editProfile).toHaveBeenCalledWith(bookId, null, "ja");
  });
});
