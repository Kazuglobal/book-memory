// 持ち主がアップロードした写真（PNG）は、送られてきたバイト列を信用せずに検査する。
import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_CHUNKS,
  PngUploadError,
  sanitizePngUpload,
} from "@/lib/pngUpload";
import { chunkTypes, ihdr, joinBytes, makePng, pngChunk } from "@/test-utils/png";
import {
  buildCoverImageStorageKey,
  buildPageImageStorageKey,
  isSupportedAssetStorageKey,
  isUploadedAssetStorageKey,
  parseCoverImageStorageKey,
  parsePageImageStorageKey,
} from "@/lib/storage/storageKey";

const ID_A = "0123456789abcdef0123456789abcdef";

function problemOf(bytes: Uint8Array): string {
  try {
    sanitizePngUpload(bytes);
  } catch (error) {
    if (error instanceof PngUploadError) return error.problem;
    throw error;
  }
  return "accepted";
}

describe("sanitizePngUpload", () => {
  it("accepts a plain PNG and reports its size", () => {
    const result = sanitizePngUpload(makePng({ width: 1200, height: 900 }));
    expect(result.width).toBe(1200);
    expect(result.height).toBe(900);
    expect(chunkTypes(result.bytes)).toEqual(["IHDR", "IDAT", "IEND"]);
  });

  it("drops chunks that can carry location and other metadata", () => {
    const withMetadata = makePng({
      extra: [
        pngChunk("eXIf", [1, 2, 3, 4]),
        pngChunk("tEXt", Array.from("Location\0Aomori", (c) => c.charCodeAt(0))),
        pngChunk("iTXt", [9, 9]),
        pngChunk("zTXt", [9]),
        pngChunk("tIME", [0, 0, 0, 0, 0, 0, 0]),
        pngChunk("PLTE", [1, 2, 3]),
      ],
    });
    const cleaned = sanitizePngUpload(withMetadata).bytes;

    expect(chunkTypes(cleaned)).toEqual(["IHDR", "PLTE", "IDAT", "IEND"]);
    expect(new TextDecoder().decode(cleaned)).not.toContain("Aomori");
  });

  it("refuses anything that is not a well-formed PNG", () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(0)]);
    expect(problemOf(jpeg)).toBe("notPng");
    expect(problemOf(new Uint8Array(4))).toBe("notPng");

    // 途中で切れている。
    const png = makePng();
    expect(problemOf(png.subarray(0, png.length - 5))).toBe("notPng");
    // IEND の後ろに別のデータを抱き合わせている。
    expect(problemOf(joinBytes(png, Uint8Array.from([0x50, 0x4b, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8])))).toBe("notPng");
    // 画素（IDAT）が無い。
    const signature = png.subarray(0, 8);
    expect(problemOf(joinBytes(signature, ihdr(800, 600), pngChunk("IEND")))).toBe("notPng");
    // 先頭が IHDR でない・IHDR が 2 つある。
    expect(problemOf(joinBytes(signature, pngChunk("IDAT", [1]), pngChunk("IEND")))).toBe("notPng");
    expect(problemOf(makePng({ extra: [ihdr(10, 10)] }))).toBe("notPng");
    // チャンクの長さが残りのバイト数より大きい。
    const lying = makePng();
    new DataView(lying.buffer).setUint32(8 + 25, 0x7fffffff);
    expect(problemOf(lying)).toBe("notPng");
  });

  // デコーダごとに壊れたチャンクの扱いが違う（審査する AI は途中でやめ、ブラウザは描く）。
  it("refuses a chunk whose CRC does not match", () => {
    const tampered = makePng({ idatBytes: 64 });
    tampered[8 + 25 + 8 + 10] ^= 0xff; // IDAT のデータを 1 バイト書き換える
    expect(problemOf(tampered)).toBe("notPng");

    const badCrc = makePng();
    badCrc[badCrc.length - 1] ^= 0xff; // IEND の CRC
    expect(problemOf(badCrc)).toBe("notPng");
  });

  // 長さ 0 のチャンクを数十万個並べると、検査のメモリが数十 MB に膨らんだ。
  it("refuses padding: empty IDAT chunks and more chunks than a real image has", () => {
    expect(problemOf(makePng({ extra: [pngChunk("IDAT")] }))).toBe("notPng");

    const manyEmpty = Array.from({ length: MAX_UPLOAD_CHUNKS }, () => pngChunk("tEXt"));
    expect(problemOf(makePng({ extra: manyEmpty }))).toBe("notPng");
    // 上限までは通る（IHDR・IDAT・IEND の 3 つを足してちょうど上限）。
    const justUnder = Array.from({ length: MAX_UPLOAD_CHUNKS - 3 }, () => pngChunk("tEXt"));
    expect(problemOf(makePng({ extra: justUnder }))).toBe("accepted");
  });

  it("refuses images that are too small, too large in pixels, or too heavy", () => {
    expect(problemOf(makePng({ width: 32, height: 600 }))).toBe("badDimensions");
    expect(problemOf(makePng({ width: 800, height: 4096 }))).toBe("badDimensions");
    expect(problemOf(makePng({ width: 2048, height: 2048 }))).toBe("accepted");
    expect(problemOf(makePng({ idatBytes: MAX_UPLOAD_BYTES }))).toBe("tooLarge");
  });
});

describe("storage keys for uploaded photos", () => {
  it("keeps uploads beside, not over, the generated picture", () => {
    expect(buildPageImageStorageKey("book_1", "page_1")).toBe("books/book_1/pages/page_1.png");
    expect(buildPageImageStorageKey("book_1", "page_1", "uploaded", ID_A)).toBe(
      `books/book_1/uploads/pages/page_1.${ID_A}.png`
    );
    expect(buildCoverImageStorageKey("book_1")).toBe("books/book_1/cover.png");
    expect(buildCoverImageStorageKey("book_1", "uploaded", ID_A)).toBe(
      `books/book_1/uploads/cover.${ID_A}.png`
    );
  });

  // 同じページへの 2 回のアップロードが同じ鍵を使うと、並行する「もどす」や本の削除と
  // 奪い合いになる（Codex の指摘、PR #34）。
  it("gives every upload its own key", () => {
    const first = buildPageImageStorageKey("book_1", "page_1", "uploaded");
    const second = buildPageImageStorageKey("book_1", "page_1", "uploaded");
    expect(first).not.toBe(second);
    expect(parsePageImageStorageKey(first)).toEqual({ bookId: "book_1", pageId: "page_1", source: "uploaded" });
    expect(buildCoverImageStorageKey("book_1", "uploaded")).not.toBe(
      buildCoverImageStorageKey("book_1", "uploaded")
    );
    // 生成物の鍵は、いつ作っても同じ。
    expect(buildPageImageStorageKey("book_1", "page_1")).toBe(buildPageImageStorageKey("book_1", "page_1"));
    expect(() => buildPageImageStorageKey("book_1", "page_1", "uploaded", "../x")).toThrow();
    expect(() => buildCoverImageStorageKey("book_1", "uploaded", "short")).toThrow();
  });

  it("parses both shapes and tells them apart", () => {
    expect(parsePageImageStorageKey("books/book_1/pages/page_1.png")).toEqual({
      bookId: "book_1",
      pageId: "page_1",
      source: "generated",
    });
    expect(parsePageImageStorageKey(`books/book_1/uploads/pages/page_1.${ID_A}.png`)).toEqual({
      bookId: "book_1",
      pageId: "page_1",
      source: "uploaded",
    });
    expect(parseCoverImageStorageKey(`books/book_1/uploads/cover.${ID_A}.png`)).toEqual({
      bookId: "book_1",
      source: "uploaded",
    });
    expect(isUploadedAssetStorageKey(`books/book_1/uploads/cover.${ID_A}.png`)).toBe(true);
    expect(isUploadedAssetStorageKey("books/book_1/cover.png")).toBe(false);
    expect(isUploadedAssetStorageKey("books/book_1/pages/page_1.png")).toBe(false);
  });

  it("still refuses keys outside the known shapes", () => {
    for (const key of [
      "books/book_1/uploads/../cover.png",
      "books/book_1/uploads/uploads/cover.png",
      "books/book_1/uploads/pages/../../cover.png",
      "books/book_1/uploads/pages/page_1.jpg",
      // 印の無い写真の鍵・印に使えない文字・生成物の鍵に印を付けたもの。
      "books/book_1/uploads/pages/page_1.png",
      "books/book_1/uploads/cover.png",
      "books/book_1/uploads/pages/page_1.0123456789abcdef/../x.png",
      "books/book_1/uploads/cover.0123456789abcde_.png",
      "books/book_1/pages/page_1.0123456789abcdef0123456789abcdef.png",
      "books/book_1/cover.0123456789abcdef0123456789abcdef.png",
      "books/../uploads/cover.png",
      "uploads/cover.png",
    ]) {
      expect(isSupportedAssetStorageKey(key)).toBe(false);
      expect(isUploadedAssetStorageKey(key)).toBe(false);
    }
    expect(() => buildPageImageStorageKey("book_1", "../x", "uploaded")).toThrow();
  });
});
