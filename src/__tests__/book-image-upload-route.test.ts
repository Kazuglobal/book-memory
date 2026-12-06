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
  pendingAssetDeletionUpsert: vi.fn(),
  pendingAssetDeletionDeleteMany: vi.fn(),
  pendingAssetDeletionUpdateMany: vi.fn(),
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
    book: { findUnique: mocks.bookFindUnique, updateMany: mocks.bookUpdate },
    page: { findUnique: mocks.pageFindUnique, updateMany: mocks.pageUpdate },
    pendingAssetDeletion: {
      upsert: mocks.pendingAssetDeletionUpsert,
      deleteMany: mocks.pendingAssetDeletionDeleteMany,
      updateMany: mocks.pendingAssetDeletionUpdateMany,
    },
    $transaction: async (fn: (tx: unknown) => unknown) =>
      fn({
        book: { updateMany: mocks.bookUpdate },
        page: { updateMany: mocks.pageUpdate },
        pendingAssetDeletion: { upsert: mocks.pendingAssetDeletionUpsert },
      }),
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
const UPLOADED_PAGE_KEY = `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.0123456789abcdef0123456789abcdef.png`;
/** すでに入っていた、前の写真。新しい写真とは別の鍵。 */
const OLD_UPLOADED_PAGE_KEY = `books/${BOOK_ID}/uploads/pages/${PAGE_ID}.ffffffffffffffffffffffffffffffff.png`;
const GENERATED_COVER_KEY = `books/${BOOK_ID}/cover.png`;
const UPLOADED_COVER_KEY = `books/${BOOK_ID}/uploads/cover.0123456789abcdef0123456789abcdef.png`;
const OLD_UPLOADED_COVER_KEY = `books/${BOOK_ID}/uploads/cover.ffffffffffffffffffffffffffffffff.png`;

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
    mocks.pageUpdate.mockResolvedValue({ count: 1 });
    mocks.bookUpdate.mockResolvedValue({ count: 1 });
    mocks.pendingAssetDeletionUpsert.mockResolvedValue({ id: "pad_1" });
    mocks.pendingAssetDeletionDeleteMany.mockResolvedValue({ count: 1 });
    mocks.pendingAssetDeletionUpdateMany.mockResolvedValue({ count: 1 });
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
    // 「読んだときの鍵のままなら」書き換える。
    expect(mocks.pageUpdate).toHaveBeenCalledWith({
      where: { id: PAGE_ID, bookId: BOOK_ID, imageStorageKey: GENERATED_PAGE_KEY },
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

  // Codex の指摘 1（PR #34）: すでに写真があるページへ入れ直し、審査を待つ間に別のタブが本を
  // 消すと、書き換える行が無い。前は「DB が同じ鍵を指しているはず」と見て写真を残していた。
  // いまは写真の鍵が毎回違うので、自分が保存した写真は必ず消せる。
  it("removes the photo it stored when the book was deleted during review", async () => {
    for (const previousKey of [GENERATED_PAGE_KEY, OLD_UPLOADED_PAGE_KEY, null]) {
      mocks.deleteUploadedImage.mockClear();
      mocks.pageFindUnique.mockResolvedValueOnce({
        id: PAGE_ID,
        bookId: BOOK_ID,
        imageStorageKey: previousKey,
        book: { status: "completed" },
      });
      mocks.pageUpdate.mockResolvedValueOnce({ count: 0 });

      expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(409);
      // 消すのは新しい写真だけ。前の写真は（本ごと消えたにせよ、別の操作のものにせよ）触らない。
      expect(mocks.deleteUploadedImage).toHaveBeenCalledTimes(1);
      expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_PAGE_KEY);
    }

    mocks.deleteUploadedImage.mockClear();
    mocks.bookFindUnique.mockResolvedValue({
      id: BOOK_ID,
      ownerTokenSalt: "salt",
      status: "completed",
      coverStorageKey: OLD_UPLOADED_COVER_KEY,
      pages: [],
    });
    mocks.bookUpdate.mockResolvedValueOnce({ count: 0 });
    expect((await putCover(upload(COVER_URL, makePng()))).status).toBe(409);
    expect(mocks.deleteUploadedImage).toHaveBeenCalledTimes(1);
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_COVER_KEY);
  });

  it("removes the photo it stored when the database write itself fails", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.pageUpdate.mockRejectedValueOnce(new Error("D1_ERROR"));
    expect((await putPage(upload(PAGE_URL, makePng()))).status).toBe(500);
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_PAGE_KEY);
    errorLog.mockRestore();
  });

  // Codex の指摘 2（PR #34）: 「もどす」と入れ直しが並ぶと、もどす側が、同時に保存された
  // 新しい写真を消せた（両方成功して絵は 404）。いまは、もどす側が消せるのは自分が読んだ
  // 古い鍵だけで、先を越されていたら何も消さずに 409 を返す。
  it("a restore that lost the race to a new upload deletes nothing", async () => {
    mocks.pageFindUnique.mockResolvedValue({
      id: PAGE_ID,
      bookId: BOOK_ID,
      imageStorageKey: OLD_UPLOADED_PAGE_KEY,
      book: { status: "completed" },
    });
    // もどす側が読んだあとに、入れ直しが DB を新しい鍵へ書き換えた → 条件に合う行が無い。
    mocks.pageUpdate.mockResolvedValueOnce({ count: 0 });
    const lost = await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));

    expect(lost.status).toBe(409);
    expect(mocks.deleteUploadedImage).not.toHaveBeenCalled();
  });

  it("a restore that won deletes only the old photo, never the one a concurrent upload wrote", async () => {
    mocks.pageFindUnique.mockResolvedValue({
      id: PAGE_ID,
      bookId: BOOK_ID,
      imageStorageKey: OLD_UPLOADED_PAGE_KEY,
      book: { status: "completed" },
    });
    const restored = await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));
    // 入れ直しは、前の鍵（OLD）を条件に書こうとして負ける → 自分の新しい写真を片付ける。
    mocks.pageUpdate.mockResolvedValueOnce({ count: 0 });
    const upload2 = await putPage(upload(PAGE_URL, makePng()));

    expect(restored.status).toBe(200);
    expect(upload2.status).toBe(409);
    expect(mocks.deleteUploadedImage.mock.calls.map(([key]) => key).sort()).toEqual(
      [OLD_UPLOADED_PAGE_KEY, UPLOADED_PAGE_KEY].sort()
    );
    // DB の最後の状態（AI の絵）が指す鍵は、消されていない。
    expect(mocks.deleteUploadedImage).not.toHaveBeenCalledWith(GENERATED_PAGE_KEY);
  });

  it("replaces the cover and drops the previous upload", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: BOOK_ID,
      ownerTokenSalt: "salt",
      status: "partial",
      coverStorageKey: OLD_UPLOADED_COVER_KEY,
      pages: [{ imagePath: null, imageStorageKey: GENERATED_PAGE_KEY }],
    });
    const response = await putCover(upload(COVER_URL, makePng()));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      data: { imagePath: `/api/books/${BOOK_ID}/cover`, uploaded: true },
    });
    expect(mocks.bookUpdate).toHaveBeenCalledWith({
      where: { id: BOOK_ID, coverStorageKey: OLD_UPLOADED_COVER_KEY },
      data: { coverStorageKey: UPLOADED_COVER_KEY },
    });
    // 新しい写真は別の鍵。消すのは、DB が指さなくなった前の写真だけ。
    expect(mocks.deleteUploadedImage).toHaveBeenCalledTimes(1);
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(OLD_UPLOADED_COVER_KEY);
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
      where: { id: PAGE_ID, bookId: BOOK_ID, imageStorageKey: UPLOADED_PAGE_KEY },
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
      where: { id: PAGE_ID, bookId: BOOK_ID, imageStorageKey: UPLOADED_PAGE_KEY },
      data: { imageStorageKey: null },
    });
  });

  it("restores the cover; a book without a dedicated cover falls back to page 1's AI picture", async () => {
    mocks.bookFindUnique.mockResolvedValue({
      id: BOOK_ID,
      ownerTokenSalt: "salt",
      status: "completed",
      coverStorageKey: UPLOADED_COVER_KEY,
      pages: [{ imagePath: null, imageStorageKey: GENERATED_PAGE_KEY, imageStatus: "completed" }],
    });
    mocks.readPageImage.mockResolvedValue(null);
    const response = await deleteCover(new Request(COVER_URL, { method: "DELETE", headers: { origin: ORIGIN } }));

    expect((await response.json()).data).toEqual({
      imagePath: `/api/books/${BOOK_ID}/cover`,
      uploaded: false,
    });
    expect(mocks.bookUpdate).toHaveBeenCalledWith({
      where: { id: BOOK_ID, coverStorageKey: UPLOADED_COVER_KEY },
      data: { coverStorageKey: null },
    });
    expect(mocks.deleteUploadedImage).toHaveBeenCalledWith(UPLOADED_COVER_KEY);
  });

  it("never deletes a generated picture, and survives a failed clean-up", async () => {
    // いま AI の絵が出ているページを「もどす」: 何も書かず、何も消さない。
    await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));
    expect(mocks.pageUpdate).not.toHaveBeenCalled();
    expect(mocks.deleteUploadedImage).not.toHaveBeenCalled();

    // 古い写真の削除予約は DB 参照解除と同じトランザクション内で記録し、
    // 即時 R2 削除に失敗してもキュー行を消さずに残す（定期処理で必ず回収される）。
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
    expect(mocks.pendingAssetDeletionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { kind_target: { kind: "uploaded_image", target: UPLOADED_PAGE_KEY } },
        create: expect.objectContaining({
          kind: "uploaded_image",
          target: UPLOADED_PAGE_KEY,
        }),
      })
    );
    expect(mocks.pendingAssetDeletionUpsert.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.deleteUploadedImage.mock.invocationCallOrder[0]
    );
    expect(mocks.pendingAssetDeletionDeleteMany).not.toHaveBeenCalled();

    // 即時 R2 削除が成功すれば、事前にトランザクション登録した予約行を片付ける。
    mocks.pendingAssetDeletionUpsert.mockClear();
    mocks.pendingAssetDeletionDeleteMany.mockClear();
    mocks.deleteUploadedImage.mockResolvedValueOnce(undefined);
    const okRestore = await deletePage(new Request(PAGE_URL, { method: "DELETE", headers: { origin: ORIGIN } }));
    expect(okRestore.status).toBe(200);
    expect(mocks.pendingAssetDeletionUpsert).toHaveBeenCalledTimes(1);
    expect(mocks.pendingAssetDeletionDeleteMany).toHaveBeenCalledWith({
      where: { kind: "uploaded_image", target: UPLOADED_PAGE_KEY },
    });

    // 差し替え時に競合（409）し、一時保存した写真の即時削除にも失敗した場合はキューへ積む。
    mocks.pendingAssetDeletionUpsert.mockClear();
    mocks.pendingAssetDeletionDeleteMany.mockClear();
    mocks.deleteUploadedImage.mockRejectedValue(new Error("storage down"));
    mocks.pageUpdate.mockResolvedValueOnce({ count: 0 });
    const conflict = await putPage(upload(PAGE_URL, makePng()));
    expect(conflict.status).toBe(409);
    expect(mocks.pendingAssetDeletionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { kind_target: { kind: "uploaded_image", target: UPLOADED_PAGE_KEY } },
      })
    );
    expect(mocks.pendingAssetDeletionDeleteMany).not.toHaveBeenCalled();
    errorLog.mockRestore();
  });
});
