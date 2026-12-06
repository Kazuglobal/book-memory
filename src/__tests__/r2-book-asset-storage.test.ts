import { describe, expect, it, vi } from "vitest";

import { createR2BookAssetStorage } from "@/lib/storage/r2BookAssetStorage";

function fakeBucket() {
  const objects = new Map<string, Uint8Array>();
  const put = vi.fn(async (key: string, value: ArrayBuffer | ArrayBufferView) => {
    const view = value instanceof ArrayBuffer
      ? new Uint8Array(value)
      : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    objects.set(key, new Uint8Array(view));
    return null;
  });
  const get = vi.fn(async (key: string) => {
    const bytes = objects.get(key);
    return bytes
      ? { arrayBuffer: async () => bytes.slice().buffer }
      : null;
  });
  const head = vi.fn(async (key: string) => (objects.has(key) ? { key } : null));
  const list = vi.fn(async ({ prefix }: { prefix: string }) => ({
    objects: [...objects.keys()]
      .filter((key) => key.startsWith(prefix))
      .map((key) => ({ key })),
    truncated: false,
  }));
  const remove = vi.fn(async (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
  });

  return {
    bucket: { put, get, head, list, delete: remove } as unknown as R2Bucket,
    objects,
    put,
    get,
    head,
    list,
    remove,
  };
}

describe("r2BookAssetStorage", () => {
  it("stores private PNGs under stable keys and reads them back", async () => {
    const r2 = fakeBucket();
    const storage = createR2BookAssetStorage(r2.bucket);

    const saved = await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/png",
    });

    expect(saved.storageKey).toBe("books/book_1/pages/page_1.png");
    expect(r2.put).toHaveBeenCalledWith(
      saved.storageKey,
      expect.any(Uint8Array),
      expect.objectContaining({
        httpMetadata: expect.objectContaining({ cacheControl: "private, no-store" }),
        customMetadata: { access: "application-gated" },
      })
    );
    await expect(storage.readPageImage(saved.storageKey)).resolves.toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/png",
    });
  });

  // 表紙の代わりの絵があるかを、画像を読まずに確かめる（一覧の表示ごとに画像全体を読まない）。
  it("checks that a picture exists with head, without downloading it", async () => {
    const r2 = fakeBucket();
    const storage = createR2BookAssetStorage(r2.bucket);
    const saved = await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/png",
    });

    await expect(storage.hasPageImage(saved.storageKey)).resolves.toBe(true);
    await expect(storage.hasPageImage("books/book_1/pages/page_2.png")).resolves.toBe(false);
    await expect(storage.hasPageImage("../../etc/passwd")).resolves.toBe(false);
    expect(r2.head).toHaveBeenCalledTimes(2);
    expect(r2.get).not.toHaveBeenCalled();
  });

  it("stores and deletes owner-only interview previews", async () => {
    const r2 = fakeBucket();
    const storage = createR2BookAssetStorage(r2.bucket);

    const saved = await storage.saveInterviewPreviewImage({
      interviewId: "interview_1",
      previewId: "preview_1",
      bytes: new Uint8Array([4, 5]),
      contentType: "image/png",
    });
    expect(saved.storageKey).toBe(
      "interviews/interview_1/previews/preview_1.png"
    );

    await storage.deleteInterviewPreviewImage(saved.storageKey);
    expect(r2.objects.has(saved.storageKey)).toBe(false);
  });

  it("deletes every object under one book prefix", async () => {
    const r2 = fakeBucket();
    r2.objects.set("books/book_1/pages/page_1.png", new Uint8Array([1]));
    r2.objects.set("books/book_1/cover.png", new Uint8Array([2]));
    r2.objects.set("books/book_2/cover.png", new Uint8Array([3]));

    await createR2BookAssetStorage(r2.bucket).deleteBookAssets("book_1");

    expect(r2.list).toHaveBeenCalledWith({
      prefix: "books/book_1/",
      limit: 1000,
      cursor: undefined,
    });
    expect([...r2.objects.keys()]).toEqual(["books/book_2/cover.png"]);
  });

  it("rejects malformed keys without touching R2", async () => {
    const r2 = fakeBucket();
    const storage = createR2BookAssetStorage(r2.bucket);

    await expect(storage.readPageImage("../../etc/passwd")).resolves.toBeNull();
    await expect(
      storage.deleteInterviewPreviewImage("books/book_1/cover.png")
    ).rejects.toThrow("Invalid interview preview storage key");
    expect(r2.get).not.toHaveBeenCalled();
  });
});
