import { afterEach, describe, expect, it, vi } from "vitest";

const BASE_OPTIONS = {
  baseUrl: "https://project-ref.supabase.co",
  serviceRoleKey: "service-role-key",
  bucket: "book-assets",
};

async function createStorage(options = BASE_OPTIONS) {
  const { createSupabaseBookAssetStorage } = await import(
    "@/lib/storage/supabaseBookAssetStorage"
  );
  return createSupabaseBookAssetStorage(options);
}

describe("supabaseBookAssetStorage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uploads page images to the bucket with service-role auth and upsert", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const storage = await createStorage();
    const result = await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });

    expect(result.storageKey).toBe("books/book_1/pages/page_1.png");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://project-ref.supabase.co/storage/v1/object/book-assets/books/book_1/pages/page_1.png",
      expect.objectContaining({
        method: "PUT",
        headers: expect.objectContaining({
          Authorization: "Bearer service-role-key",
          apikey: "service-role-key",
          "Content-Type": "image/png",
          "x-upsert": "true",
        }),
      })
    );
  });

  it("reads page images with service-role auth", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    });
    vi.stubGlobal("fetch", fetchMock);

    const storage = await createStorage();
    const image = await storage.readPageImage("books/book_1/pages/page_1.png");

    expect(image?.contentType).toBe("image/png");
    expect(image?.bytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetchMock).toHaveBeenCalledWith(
      "https://project-ref.supabase.co/storage/v1/object/book-assets/books/book_1/pages/page_1.png",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("returns null for missing objects and malformed keys", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal("fetch", fetchMock);

    const storage = await createStorage();

    await expect(
      storage.readPageImage("books/book_1/pages/page_1.png")
    ).resolves.toBeNull();
    await expect(storage.readPageImage("../../etc/passwd")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("mints signed read URLs scoped to the object with the requested TTL", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        signedURL: "/object/sign/book-assets/books/book_1/pages/page_1.png?token=abc",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const storage = await createStorage();
    const signedUrl = await storage.createSignedReadUrl?.(
      "books/book_1/pages/page_1.png",
      300
    );

    expect(signedUrl).toBe(
      "https://project-ref.supabase.co/storage/v1/object/sign/book-assets/books/book_1/pages/page_1.png?token=abc"
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://project-ref.supabase.co/storage/v1/object/sign/book-assets/books/book_1/pages/page_1.png",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ expiresIn: 300 }),
      })
    );
  });

  it("deletes every stored page object for a book", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ name: "page_1.png" }, { name: "page_2.png" }],
      })
      .mockResolvedValueOnce({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const storage = await createStorage();
    await expect(storage.deleteBookAssets("book_1")).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://project-ref.supabase.co/storage/v1/object/list/book-assets",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ prefix: "books/book_1/pages", limit: 1000 }),
      })
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://project-ref.supabase.co/storage/v1/object/book-assets",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({
          prefixes: [
            "books/book_1/pages/page_1.png",
            "books/book_1/pages/page_2.png",
          ],
        }),
      })
    );
  });

  it("treats an empty listing as already deleted", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [],
    });
    vi.stubGlobal("fetch", fetchMock);

    const storage = await createStorage();
    await expect(storage.deleteBookAssets("book_1")).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid bucket names", async () => {
    await expect(
      createStorage({ ...BASE_OPTIONS, bucket: "bad bucket/name" })
    ).rejects.toThrow("Invalid BOOK_STORAGE_BUCKET: bad bucket/name");
  });

  it("rejects http base URLs in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    await expect(
      createStorage({ ...BASE_OPTIONS, baseUrl: "http://project-ref.supabase.co" })
    ).rejects.toThrow("BOOK_STORAGE_BASE_URL must use https in production");
  });
});
