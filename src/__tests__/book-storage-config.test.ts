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

  it("throws for unsupported BOOK_STORAGE_DRIVER values", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "remote");

    const { getBookAssetStorage } = await import("@/lib/storage");

    expect(() => getBookAssetStorage()).toThrow(
      "Unsupported BOOK_STORAGE_DRIVER: remote"
    );
  });
});
