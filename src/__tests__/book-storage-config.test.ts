import { afterEach, describe, expect, it, vi } from "vitest";

describe("book storage config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("defaults to the local book storage driver", async () => {
    vi.unstubAllEnvs();

    const { getBookAssetStorage } = await import("@/lib/storage");

    expect(() => getBookAssetStorage()).not.toThrow();
  });

  it("selects the remote book storage driver", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "remote");
    vi.stubEnv("BOOK_STORAGE_BASE_URL", "https://assets.example.com");
    vi.stubEnv("BOOK_STORAGE_WRITE_TOKEN", "token");

    const { getBookAssetStorage } = await import("@/lib/storage");

    expect(() => getBookAssetStorage()).not.toThrow();
  });

  it("rejects the removed supabase book storage driver", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "supabase");
    vi.stubEnv("BOOK_STORAGE_BASE_URL", "https://project-ref.supabase.co");
    vi.stubEnv("BOOK_STORAGE_WRITE_TOKEN", "service-role-key");
    vi.stubEnv("BOOK_STORAGE_BUCKET", "book-assets");

    const { getBookAssetStorage } = await import("@/lib/storage");

    expect(() => getBookAssetStorage()).toThrow(
      "Unsupported BOOK_STORAGE_DRIVER: supabase"
    );
  });

  it("throws for unsupported BOOK_STORAGE_DRIVER values", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "unsupported");

    const { getBookAssetStorage } = await import("@/lib/storage");

    expect(() => getBookAssetStorage()).toThrow(
      "Unsupported BOOK_STORAGE_DRIVER: unsupported"
    );
  });
});
