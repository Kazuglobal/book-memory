import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

// Operational migration code is deliberately plain ESM so it runs without a
// TypeScript loader on an operator workstation.
const migration = await import("../../scripts/lib/cloudflare-migration.mjs");

describe("Cloudflare migration tooling", () => {
  it("fills D1-only Book columns while preserving legacy values", () => {
    const row = migration.selectTargetRow("Book", {
      id: "book_1",
      interviewId: "interview_1",
      title: "Grandma's day",
      authorName: null,
      ownerTokenSalt: "owner-salt",
      isLatest: true,
      illustrationStyle: "watercolor",
      status: "completed",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    expect(row.coverStorageKey).toBeNull();
    expect(row.coverStatus).toBe("pending");
    expect(row.coverPrompt).toBeNull();
    expect(row.title).toBe("Grandma's day");
  });

  it("normalizes emails before exact D1 matching", () => {
    const row = migration.transformLegacyRow("Payment", {
      email: "  Family@Example.COM ",
    });

    expect(row.email).toBe("family@example.com");
  });

  it("encodes SQL text safely and rejects NUL bytes", () => {
    expect(migration.sqlLiteral("Grandma's day")).toBe("'Grandma''s day'");
    expect(() => migration.sqlLiteral("bad\0value")).toThrow("NUL");
  });

  it("uses the same digest for PostgreSQL booleans and D1 integers", () => {
    const source = migration.digestRows(
      [{ id: "share_1", isPublic: true }],
      ["id", "isPublic"]
    );
    const target = migration.digestRows(
      [{ id: "share_1", isPublic: 1 }],
      ["id", "isPublic"]
    );

    expect(target).toBe(source);
  });

  it("refuses to store customer-data bundles inside the repository", () => {
    expect(() =>
      migration.assertOutsideRepository("./backups/customer", process.cwd())
    ).toThrow("outside the repository");
  });

  it("rejects an outside output whose junction ancestor resolves into the repository", async () => {
    const temporary = await mkdtemp(path.join(os.tmpdir(), "omoide-output-root-"));
    const repository = path.join(temporary, "repository");
    const captured = path.join(repository, "captured");
    const outside = path.join(temporary, "outside");
    const redirected = path.join(outside, "redirected");
    await mkdir(captured, { recursive: true });
    await mkdir(outside, { recursive: true });
    try {
      await symlink(
        captured,
        redirected,
        process.platform === "win32" ? "junction" : "dir"
      );
      expect(() =>
        migration.assertOutsideRepository(
          path.join(redirected, "customer-export"),
          repository
        )
      ).toThrow(/symbolic link|reparse|outside the repository/);
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  });

  it("accepts rclone SHA-256 fields without losing byte counts", () => {
    const digest = "a".repeat(64);
    expect(
      migration.normalizeInventoryEntries([
        { Path: "books/book_1/page.png", Size: 1234, Hashes: { "SHA-256": digest } },
      ])
    ).toEqual([
      { key: "books/book_1/page.png", bytes: 1234, sha256: digest },
    ]);
  });

  it("rejects inventories without SHA-256 or with duplicate keys", () => {
    expect(() =>
      migration.normalizeInventoryEntries([{ Path: "book.png", Size: 10, Hashes: {} }])
    ).toThrow("SHA-256");
    expect(() =>
      migration.normalizeInventoryEntries([
        { Path: "book.png", Size: 10, sha256: "a".repeat(64) },
        { Path: "book.png", Size: 10, sha256: "b".repeat(64) },
      ])
    ).toThrow("duplicate key");
  });

  it("accepts the keys of photos the owner uploaded, bound to the same records", () => {
    expect(() =>
      migration.validateTargetStorageKeys("Page", {
        id: "page_1",
        bookId: "book_1",
        imageStorageKey: "books/book_1/uploads/pages/page_1.0123456789abcdef0123456789abcdef.png",
      })
    ).not.toThrow();
    expect(() =>
      migration.validateTargetStorageKeys("Book", {
        id: "book_1",
        coverStorageKey: "books/book_1/uploads/cover.0123456789abcdef0123456789abcdef.png",
      })
    ).not.toThrow();
    expect(() =>
      migration.validateTargetStorageKeys("Page", {
        id: "page_1",
        bookId: "book_1",
        imageStorageKey: "books/book_2/uploads/pages/page_1.0123456789abcdef0123456789abcdef.png",
      })
    ).toThrow("different record");
  });

  it("binds migrated storage keys to their owning records", () => {
    expect(() =>
      migration.validateTargetStorageKeys("Page", {
        id: "page_1",
        bookId: "book_1",
        imageStorageKey: "books/book_2/pages/page_1.png",
      })
    ).toThrow("different record");
    expect(() =>
      migration.validateTargetStorageKeys("Book", {
        id: "book_1",
        coverStorageKey: "books/book_1/cover.png",
      })
    ).not.toThrow();
    expect(() =>
      migration.validateTargetStorageKeys("Interview", {
        id: "../outside",
        previewStorageKey: `interviews/../outside/previews/legacy-${"a".repeat(24)}.png`,
      })
    ).toThrow("different record");
  });

  it("digests every target column for each table", () => {
    const row = {
      id: "like_1",
      bookId: "book_1",
      visitorIdHash: "visitor",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    expect(migration.tableRowDigest("BookLike", [row])).toBe(
      migration.digestRows([row], migration.TARGET_COLUMNS.BookLike)
    );
  });

  it("authenticates migration manifests with an operator-only HMAC", () => {
    const key = "operator-only-manifest-key-1234567890";
    const signed = migration.signManifest({ schemaVersion: 2, tables: {} }, key);

    expect(migration.verifyManifestIntegrity(signed, key)).toEqual({
      schemaVersion: 2,
      tables: {},
    });
    expect(() =>
      migration.verifyManifestIntegrity(
        { ...signed, tables: { Book: { count: 1 } } },
        key
      )
    ).toThrow("verification failed");
  });

  it("rejects a symlink that escapes an object root", async () => {
    const temporary = await mkdtemp(path.join(os.tmpdir(), "omoide-object-root-"));
    const root = path.join(temporary, "objects");
    const outside = path.join(temporary, "outside");
    await mkdir(root);
    await mkdir(outside);
    const bytes = Buffer.from("private-local-file");
    await writeFile(path.join(outside, "secret.png"), bytes);
    try {
      await symlink(outside, path.join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
      await expect(
        migration.readVerifiedFileInsideRoot(root, "linked/secret.png", {
          bytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        })
      ).rejects.toThrow(/symbolic link|real path escaped/);
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  });
});
