import { afterEach, describe, expect, it, vi } from "vitest";

describe("remoteBookAssetStorage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uploads page images to the configured remote storage endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon",
      writeToken: "token",
    });

    const result = await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });

    expect(result.storageKey).toBe("books/book_1/pages/page_1.png");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://assets.example.com/ehon/books/book_1/pages/page_1.png",
      expect.objectContaining({
        method: "PUT",
        headers: expect.objectContaining({
          Authorization: "Bearer token",
          "Content-Type": "image/png",
        }),
      })
    );
  });

  it("reads page images with the write token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    });
    vi.stubGlobal("fetch", fetchMock);

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon/",
      writeToken: "token",
    });

    const image = await storage.readPageImage("books/book_1/pages/page_1.png");

    expect(image?.contentType).toBe("image/png");
    expect(image?.bytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetchMock).toHaveBeenCalledWith(
      "https://assets.example.com/ehon/books/book_1/pages/page_1.png",
      expect.objectContaining({
        method: "GET",
        headers: { Authorization: "Bearer token" },
      })
    );
  });

  it("returns null for missing remote images and malformed keys", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal("fetch", fetchMock);

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon",
      writeToken: "token",
    });

    await expect(
      storage.readPageImage("books/book_1/pages/page_1.png")
    ).resolves.toBeNull();
    await expect(storage.readPageImage("../../etc/passwd")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("checks that a picture exists with a HEAD request", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: false, status: 404 });
    vi.stubGlobal("fetch", fetchMock);

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon",
      writeToken: "token",
    });

    await expect(storage.hasPageImage("books/book_1/pages/page_1.png")).resolves.toBe(true);
    await expect(storage.hasPageImage("books/book_1/pages/page_2.png")).resolves.toBe(false);
    await expect(storage.hasPageImage("../../etc/passwd")).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://assets.example.com/ehon/books/book_1/pages/page_1.png",
      expect.objectContaining({ method: "HEAD", headers: { Authorization: "Bearer token" } })
    );
  });

  // 汎用の HTTP 置き場は HEAD を受けない・GET 専用の署名 URL へ飛ばす（HEAD は 403）ことがある。
  // 404 以外の HEAD の失敗は GET で確かめ直す: GET で取れる絵を「無い」「故障」と言わない。
  it.each([405, 501, 403])(
    "falls back to GET when HEAD answers %i",
    async (headStatus) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: headStatus })
        .mockResolvedValueOnce({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1]).buffer });
      vi.stubGlobal("fetch", fetchMock);

      const { createRemoteBookAssetStorage } = await import(
        "@/lib/storage/remoteBookAssetStorage"
      );
      const storage = createRemoteBookAssetStorage({
        baseUrl: "https://assets.example.com/ehon",
        writeToken: "token",
      });

      await expect(storage.hasPageImage("books/book_1/pages/page_1.png")).resolves.toBe(true);
      expect(fetchMock.mock.calls.map(([, init]) => init.method)).toEqual(["HEAD", "GET"]);
    }
  );

  it("fails closed when a remote existence check fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon",
      writeToken: "token",
    });

    // HEAD も GET も失敗するなら本当の故障: 「無い」にせず例外にする（fail-closed）。
    await expect(storage.hasPageImage("books/book_1/pages/page_1.png")).rejects.toThrow(
      "Book storage read failed with status 500"
    );
  });

  it("fails closed when a remote read fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    vi.stubGlobal("fetch", fetchMock);

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon",
      writeToken: "token",
    });

    await expect(
      storage.readPageImage("books/book_1/pages/page_1.png")
    ).rejects.toThrow("Book storage read failed with status 500");
  });

  it("deletes book assets from the configured remote storage endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal("fetch", fetchMock);

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon",
      writeToken: "token",
    });

    await expect(storage.deleteBookAssets("book_1")).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://assets.example.com/ehon/books/book_1",
      {
        method: "DELETE",
        headers: {
          Authorization: "Bearer token",
        },
      }
    );
  });

  it("treats missing remote book assets as already deleted", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal("fetch", fetchMock);

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon",
      writeToken: "token",
    });

    await expect(storage.deleteBookAssets("book_1")).resolves.toBeUndefined();
  });

  it("fails closed when remote storage deletion fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    vi.stubGlobal("fetch", fetchMock);

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );
    const storage = createRemoteBookAssetStorage({
      baseUrl: "https://assets.example.com/ehon",
      writeToken: "token",
    });

    await expect(storage.deleteBookAssets("book_1")).rejects.toThrow(
      "Book storage delete failed with status 500"
    );
  });

  it("rejects http storage URLs in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const { createRemoteBookAssetStorage } = await import(
      "@/lib/storage/remoteBookAssetStorage"
    );

    expect(() =>
      createRemoteBookAssetStorage({
        baseUrl: "http://assets.example.com",
        writeToken: "token",
      })
    ).toThrow("BOOK_STORAGE_BASE_URL must use https in production");
  });
});
