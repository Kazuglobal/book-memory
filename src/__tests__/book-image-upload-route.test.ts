// 持ち主が AI の絵・表紙を自分の写真に替える／元に戻す API（2026-11-19）。
// 守ること: 同一オリジンと持ち主だけ、PNG だけ、審査に通ったものだけ保存する（fail-closed）、
// AI の絵は上書きしない、戻すと写真は消える。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePng } from "@/test-utils/png";
import { MAX_UPLOAD_BYTES } from "@/lib/pngUpload";

const mocks = vi.hoisted(() => ({
  bookFindUnique: vi.fn(),
  bookUpdate: vi.fn(),
  pageFindUnique: vi.fn(),
  pageUpdate: vi.fn(),
  assertCanEditBook: vi.fn(),
  savePageImage: vi.fn(),
  saveCoverImage: vi.fn(),
  readPageImage: vi.fn(),
  deleteUploadedImage: vi.fn(),
  moderateUploadedImage: vi.fn(),
  checkBookPublicationRateLimit: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    book: { findUnique: mocks.bookFindUnique, update: mocks.bookUpdate },
    page: { findUnique: mocks.pageFindUnique, update: mocks.pageUpdate },
  },
}));
vi.mock("@/lib/bookOwnership", () => ({ assertCanEditBook: mocks.assertCanEditBook }));
vi.mock("@/lib/storage", () => ({
  bookAssetStorage: {
    savePageImage: mocks.savePageImage,
    saveCoverImage: mocks.saveCoverImage,
    readPageImage: mocks.readPageImage,
    deleteUploadedImage: mocks.deleteUploadedImage,
  },
  supportsSignedReadUrls: () => false,
}));
vi.mock("@/lib/geminiText", () => ({
  moderateUploadedImage: mocks.moderateUploadedImage,
  moderateBookContent: vi.fn(),
}));
vi.mock("@/lib/rateLimit", () => ({
  checkBookPublicationRateLimit: mocks.checkBookPublicationRateLimit,
}));

const BOOK_ID = "clxbookidvalidabcde12345";
const PAGE_ID = "clxpageidvalidabcde12345";
const ORIGIN = "http://localhost:3000";
const PAGE_URL = `${ORIGIN}/api/books/${BOOK_ID}/pages/${PAGE_ID}/image`;
const COVER_URL = `${ORIGIN}/api/books/${BOOK_ID}/cover`;
const GENERATED_PAGE_KEY = `books/${BOOK_ID}/pages/${PAGE_ID}.png`;
const UPLOADED_PAGE_KEY = `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.png`;
const GENERATED_COVER_KEY = `books/${BOOK_ID}/cover.png`;
const UPLOADED_COVER_KEY = `books/${BOOK_ID}/uploads/cover.png`;

function upload(url: string, body: Uint8Array | null, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "PUT",
    headers: { origin: ORIGIN, "content-type": "image/png", ...headers },
    body: body ? Buffer.from(body) : undefined,
  });
}

async function putPage(request: Request, params = { bookId: BOOK_ID, pageId: PAGE_ID }) {
  const { PUT } = await import("@/app/api/books/[bookId]/pages/[pageId]/image/route");
  return PUT(request, { params: Promise.resolve(params) });
}
async function deletePage(request: Request) {
  const { DELETE } = await import("@/app/api/books/[bookId]/pages/[pageId]/image/route");
  return DELETE(request, { params: Promise.resolve({ bookId: BOOK_ID, pageId: PAGE_ID }) });
}
async function putCover(request: Request) {
  const { PUT } = await import("@/app/api/books/[bookId]/cover/route");
  return PUT(request, { params: Promise.resolve({ bookId: BOOK_ID }) });
}
async function deleteCover(request: Request) {
  const { DELETE } = await import("@/app/api/books/[bookId]/cover/route");
  return DELETE(request, { params: Promise.resolve({ bookId: BOOK_ID }) });
}

function expectNothingSaved() {
  expect(mocks.savePageImage).not.toHaveBeenCalled();
  expect(mocks.saveCoverImage).not.toHaveBeenCalled();
  expect(mocks.pageUpdate).not.toHaveBeenCalled();
  expect(mocks.bookUpdate).not.toHaveBeenCalled();
  expect(mocks.deleteUploadedImage).not.toHaveBeenCalled();
}

describe("owner photo upload API", () => {
  beforeEach(() => {
    // 所有者の確認（select: ownerTokenSalt）と、表紙の処理（select: status ほか）の両方に答える。
    mocks.bookFindUnique.mockResolvedValue({
      id: BOOK_ID,
      ownerTokenSalt: "salt",
      status: "completed",
      coverStorageKey: GENERATED_COVER_KEY,
      pages: [{ imagePath: null, imageStorageKey: GENERATED_PAGE_KEY }],
    });
    mocks.pageFindUnique.mockResolvedValue({
      id: PAGE_ID,
      bookId: BOOK_ID,
      imageStorageKey: GENERATED_PAGE_KEY,
      book: { status: "completed" },
    });
    mocks.assertCanEditBook.mockResolvedValue(true);
    mocks.checkBookPublicationRateLimit.mockResolvedValue({ allowed: true });
    mocks.moderateUploadedImage.mockResolvedValue({ allowed: true });
    mocks.savePageImage.mockResolvedValue({ storageKey: UPLOADED_PAGE_KEY });
    mocks.saveCoverImage.mockResolvedValue({ storageKey: UPLOADED_COVER_KEY });
    mocks.readPageImage.mockResolvedValue({ bytes: new Uint8Array(1), contentType: "image/png" });
    mocks.deleteUploadedImage.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("saves a reviewed photo beside the generated picture and points the page at it", async () => {
    const response = await putPage(upload(PAGE_URL, makePng()));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: { imagePath: `/api/books/${BOOK_ID}/pages/${PAGE_ID}/image`, uploaded: true },
    });
    expect(mocks.moderateUploadedImage).toHaveBeenCalledTimes(1);
    expect(mocks.savePageImage).toHaveBeenCalledWith(
      expect.objectContaining({ bookId: BOOK_ID, pageId: PAGE_ID, source: "uploaded", contentType: "image/png" })
    );
    // imageStatus には触らない: 「AI の生成がどう終わったか」の記録で、返金の審査が数えている。
    expect(mocks.pageUpdate).toHaveBeenCalledWith({
      where: { id: PAGE_ID },
      data: { imageStorageKey: UPLOADED_PAGE_KEY },
    });
    // AI の絵は消さない（戻せるように）。
    expect(mocks.deleteUploadedImage).not.toHaveBeenCalled();
  });

  it("stores the cleaned bytes, not what was sent", async () => {
    const { pngChunk } = await import("@/test-utils/png");
    const sent = makePng({ extra: [pngChunk("eXIf", [1, 2, 3, 4])] });
    await putPage(upload(PAGE_URL, sent));

    const saved = mocks.savePageImage.mock.calls[0][0].bytes as Uint8Array;
    expect(saved.length).toBeLessThan(sent.length);
    expect(new TextDecoder("latin1").decode(saved)).not.toContain("eXIf");
    // 審査に出したのも同じ（掃除後の）バイト列。
    expect(mocks.moderateUploadedImage.mock.calls[0][0].bytes).toBe(saved);
  });

  it("refuses a request from another origin before touching anything", async () => {
    const response = await putPage(upload(PAGE_URL, makePng(), { origin: "https://evil.example" }));
    expect(response.status).toBe(403);
    expect(mocks.bookFindUnique).not.toHaveBeenCalled();
    expectNothingSaved();
  });

  it("answers 404 to anyone who does not own the book, without reading the photo", async () => {
    mocks.assertCanEditBook.mockResolvedValue(false);
    for (const response of [
      await putPage(upload(PAGE_URL, makePng())),
      await putCover(upload(COVER_URL, makePng())),
      await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } })),
      await deleteCover(new Request(COVER_URL, { method: "DELETE", headers: { origin: ORIGIN } })),
    ]) {
      expect(response.status).toBe(404);
    }
    expect(mocks.moderateUploadedImage).not.toHaveBeenCalled();
    expectNothingSaved();
  });

  it("answers 404 for a book that does not exist and 400 for a malformed id", async () => {
    mocks.bookFindUnique.mockResolvedValueOnce(null);
    expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(404);
    expect((await putPage(upload(PAGE_URL, makePng()), { bookId: "../etc", pageId: PAGE_ID })).status).toBe(400);
    expectNothingSaved();
  });

  it("refuses a page that belongs to another book", async () => {
    mocks.pageFindUnique.mockResolvedValue({
      id: PAGE_ID,
      bookId: "clxotherbookidabcde12345",
      imageStorageKey: null,
      book: { status: "completed" },
    });
    expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(404);
    expectNothingSaved();
  });

  it("refuses a book that is still being generated", async () => {
    mocks.pageFindUnique.mockResolvedValue({
      id: PAGE_ID,
      bookId: BOOK_ID,
      imageStorageKey: null,
      book: { status: "generating" },
    });
    expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(400);
    expectNothingSaved();
  });

  it("refuses bodies that are not a PNG, are empty, or are too large", async () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(64).fill(0)]);
    expect((await putPage(upload(PAGE_URL, jpeg))).status).toBe(400);
    expect((await putPage(upload(PAGE_URL, makePng(), { "content-type": "image/jpeg" }))).status).toBe(400);
    expect((await putPage(upload(PAGE_URL, null))).status).toBe(400);
    expect((await putPage(upload(PAGE_URL, makePng({ width: 9000, height: 9000 })))).status).toBe(400);
    // Content-Length が小さく偽られていても、読みながら数えて止める。
    const huge = upload(PAGE_URL, makePng({ idatBytes: MAX_UPLOAD_BYTES + 10 }));
    expect((await putPage(huge)).status).toBe(413);
    expect(mocks.moderateUploadedImage).not.toHaveBeenCalled();
    // 形の悪い写真も回数に数える（検査だけを何度も走らせられないように）。
    expect(mocks.checkBookPublicationRateLimit).toHaveBeenCalledTimes(5);
    expectNothingSaved();
  });

  it("stops at the rate limit before reading the photo", async () => {
    mocks.checkBookPublicationRateLimit.mockResolvedValue({ allowed: false });
    const request = upload(PAGE_URL, makePng());
    const response = await putPage(request);

    expect(response.status).toBe(429);
    expect(request.bodyUsed).toBe(false);
    expect(mocks.moderateUploadedImage).not.toHaveBeenCalled();
    expectNothingSaved();
  });

  it("does not count 'back to the AI picture' against the review limit", async () => {
    mocks.checkBookPublicationRateLimit.mockResolvedValue({ allowed: false });
    const response = await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));
    expect(response.status).toBe(200);
    expect(mocks.checkBookPublicationRateLimit).not.toHaveBeenCalled();
  });

  // 審査を待つ間に本が消されると、DB の更新が失敗する。保存した写真を残さない。
  it("deletes the photo it just stored when the book is gone by the time it is attached", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.pageUpdate.mockRejectedValueOnce(new Error("P2025: record not found"));
    expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(500);
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_PAGE_KEY);

    // すでに写真が入っていたページへの入れ直し: DB は同じ鍵を指したままなので、消さない。
    mocks.deleteUploadedImage.mockClear();
    mocks.pageFindUnique.mockResolvedValueOnce({
      id: PAGE_ID,
      bookId: BOOK_ID,
      imageStorageKey: UPLOADED_PAGE_KEY,
      book: { status: "completed" },
    });
    mocks.pageUpdate.mockRejectedValueOnce(new Error("D1_ERROR"));
    expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(500);
    expect(mocks.deleteUploadedImage).not.toHaveBeenCalled();

    mocks.deleteUploadedImage.mockClear();
    mocks.bookUpdate.mockRejectedValueOnce(new Error("P2025: record not found"));
    expect((await putCover(upload(COVER_URL, makePng()))).status).toBe(500);
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_COVER_KEY);
    errorLog.mockRestore();
  });

  it("fails closed: nothing is saved when review is refused, unavailable or over its limit", async () => {
    mocks.moderateUploadedImage.mockResolvedValueOnce({ allowed: false, reason: "x" });
    expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(403);

    mocks.moderateUploadedImage.mockRejectedValueOnce(new Error("Gemini down"));
    expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(503);

    // 「allowed」が true 以外（壊れた応答）も通さない。
    mocks.moderateUploadedImage.mockResolvedValueOnce({ allowed: "yes" });
    expect((await putCover(upload(COVER_URL, makePng()))).status).toBe(403);

    mocks.checkBookPublicationRateLimit.mockResolvedValueOnce({ allowed: false });
    const limited = await putCover(upload(COVER_URL, makePng()));
    expect(limited.status).toBe(429);

    expectNothingSaved();
  });

  it("replaces the cover and drops the previous upload", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: BOOK_ID,
      ownerTokenSalt: "salt",
      status: "partial",
      coverStorageKey: UPLOADED_COVER_KEY,
      pages: [{ imagePath: null, imageStorageKey: GENERATED_PAGE_KEY }],
    });
    const response = await putCover(upload(COVER_URL, makePng()));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: { imagePath: `/api/books/${BOOK_ID}/cover`, uploaded: true },
    });
    expect(mocks.bookUpdate).toHaveBeenCalledWith({
      where: { id: BOOK_ID },
      data: { coverStorageKey: UPLOADED_COVER_KEY },
    });
    // 同じ鍵に上書きしたので、消してはいけない。
    expect(mocks.deleteUploadedImage).not.toHaveBeenCalled();
  });

  it("restores the generated picture and deletes the uploaded photo", async () => {
    mocks.pageFindUnique.mockResolvedValue({
      id: PAGE_ID,
      bookId: BOOK_ID,
      imageStorageKey: UPLOADED_PAGE_KEY,
      book: { status: "completed" },
    });
    const response = await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));

    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({
      imagePath: `/api/books/${BOOK_ID}/pages/${PAGE_ID}/image`,
      uploaded: false,
    });
    expect(mocks.readPageImage).toHaveBeenCalledWith(GENERATED_PAGE_KEY);
    expect(mocks.pageUpdate).toHaveBeenCalledWith({
      where: { id: PAGE_ID },
      data: { imageStorageKey: GENERATED_PAGE_KEY },
    });
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_PAGE_KEY);
    expect(mocks.moderateUploadedImage).not.toHaveBeenCalled();
  });

  it("goes back to no picture when the page never had a generated one", async () => {
    mocks.pageFindUnique.mockResolvedValue({
      id: PAGE_ID,
      bookId: BOOK_ID,
      imageStorageKey: UPLOADED_PAGE_KEY,
      book: { status: "partial" },
    });
    mocks.readPageImage.mockResolvedValue(null);
    const response = await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));

    expect((await response.json()).data).toEqual({ imagePath: null, uploaded: false });
    expect(mocks.pageUpdate).toHaveBeenCalledWith({
      where: { id: PAGE_ID },
      data: { imageStorageKey: null },
    });
  });

  it("restores the cover; a book without a dedicated cover falls back to its first page", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: BOOK_ID,
      ownerTokenSalt: "salt",
      status: "completed",
      coverStorageKey: UPLOADED_COVER_KEY,
      pages: [{ imagePath: null, imageStorageKey: GENERATED_PAGE_KEY }],
    });
    mocks.readPageImage.mockResolvedValue(null);
    const response = await deleteCover(new Request(COVER_URL, { method: "DELETE", headers: { origin: ORIGIN } }));

    expect((await response.json()).data).toEqual({
      imagePath: `/api/books/${BOOK_ID}/pages/${PAGE_ID}/image`,
      uploaded: false,
    });
    expect(mocks.bookUpdate).toHaveBeenCalledWith({ where: { id: BOOK_ID }, data: { coverStorageKey: null } });
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_COVER_KEY);
  });

  it("never deletes a generated picture, and survives a failed clean-up", async () => {
    // いま AI の絵が出ているページを「もどす」: 何も消さない。
    await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));
    expect(mocks.deleteUploadedImage).not.toHaveBeenCalled();

    // 古い写真の削除に失敗しても、差し替え自体は成功として返す。
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.pageFindUnique.mockResolvedValue({
      id: PAGE_ID,
      bookId: BOOK_ID,
      imageStorageKey: UPLOADED_PAGE_KEY,
      book: { status: "completed" },
    });
    mocks.deleteUploadedImage.mockRejectedValue(new Error("storage down"));
    const response = await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));
    expect(response.status).toBe(200);
    errorLog.mockRestore();
  });
});
