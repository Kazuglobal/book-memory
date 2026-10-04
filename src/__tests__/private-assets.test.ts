import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isPrivateAssetPath } from "@/lib/privateAssetPaths";

const { assertNoPrivateAssets } = await import("../../scripts/lib/private-assets.mjs");
const { quarantineLegacyImages } = await import("../../scripts/quarantine-legacy-images.mjs");
const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ehon-quarantine-"));
  roots.push(root);
  fs.mkdirSync(path.join(root, "public", "books", "book_1", "pages"), { recursive: true });
  fs.writeFileSync(path.join(root, "public", "books", "book_1", "pages", "page_1.png"), "synthetic-private-bytes");
  return root;
}

describe("private asset paths", () => {
  it.each(["/books/b/p.png", "/books", "/BOOKS/b/p.png", "/%62ooks/b/p.png", "//books//b/p.png", "/x/%2e%2e/books/b/p.png", "/interviews/i/previews/p.png", "/books%2fb/p.png"])("blocks %s", (pathname) => {
    expect(isPrivateAssetPath(`https://example.com${pathname}`)).toBe(true);
  });
  it.each(["/book/b", "/api/books/b/pages/p/image", "/share/s", "/bookshelf.png", "/lp/demo.png"])("allows %s", (pathname) => {
    expect(isPrivateAssetPath(`https://example.com${pathname}`)).toBe(false);
  });
});

describe("private asset release gate", () => {
  it("rejects residual assets, preserves bytes outside public, and is repeatable", () => {
    const root = fixture();
    expect(() => assertNoPrivateAssets(path.join(root, "public"))).toThrow("must not be published");
    expect(quarantineLegacyImages(root)).toBe(1);
    expect(fs.readFileSync(path.join(root, "storage", "legacy-public", "books", "book_1", "pages", "page_1.png"), "utf8")).toBe("synthetic-private-bytes");
    expect(() => assertNoPrivateAssets(path.join(root, "public"))).not.toThrow();
    expect(quarantineLegacyImages(root)).toBe(0);
  });
  it("preserves originals if the private copy has different bytes", () => {
    const root = fixture();
    const destination = path.join(root, "storage", "legacy-public", "books", "book_1", "pages", "page_1.png");
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, "different-bytes");
    expect(() => quarantineLegacyImages(root)).toThrow("conflict");
    expect(fs.readFileSync(path.join(root, "public", "books", "book_1", "pages", "page_1.png"), "utf8")).toBe("synthetic-private-bytes");
    expect(fs.readFileSync(destination, "utf8")).toBe("different-bytes");
  });
});
