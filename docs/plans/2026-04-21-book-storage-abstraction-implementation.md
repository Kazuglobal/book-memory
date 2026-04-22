# Book Storage Abstraction Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace direct local filesystem coupling with a `storageKey`-first book image contract that keeps existing local behavior but allows future remote storage drivers.

**Architecture:** Add `Page.imageStorageKey` as the canonical persisted reference, introduce a `BookAssetStorage` abstraction with local driver + driver selection, then route all book-image write/read/delete paths through that abstraction while keeping `imagePath` as a temporary fallback for legacy rows.

**Tech Stack:** Next.js App Router, Prisma, TypeScript, Vitest, local filesystem driver behind `src/lib/storage`

---

### Task 1: Add the Canonical Storage Key Column

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_add_page_image_storage_key/migration.sql`
- Test: `src/__tests__/book-response.test.ts`

**Step 1: Write the failing schema-aware response test**

```ts
import { describe, expect, it } from "vitest";
import { toBookResponse } from "@/lib/bookResponse";

describe("toBookResponse", () => {
  it("prefers imageStorageKey-backed URLs over legacy imagePath", () => {
    const book = {
      id: "book_1",
      title: "思い出",
      illustrationStyle: "storybook",
      status: "completed",
      createdAt: new Date("2026-04-21T00:00:00.000Z"),
      pages: [
        {
          id: "page_1",
          pageIndex: 0,
          text: "表紙",
          imagePath: "/legacy/books/book_1/page-00.png",
          imageStorageKey: "books/book_1/pages/page_1.png",
          imageStatus: "completed",
        },
      ],
    };

    const response = toBookResponse(book);

    expect(response.pages[0].imagePath).toBe("/books/book_1/pages/page_1.png");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-response.test.ts`
Expected: FAIL because `bookResponse` does not know about `imageStorageKey`.

**Step 3: Add the minimal schema change**

```prisma
model Page {
  id              String   @id @default(cuid())
  bookId          String
  pageIndex       Int
  text            String
  imagePath       String?
  imageStorageKey String?
  imageStatus     String   @default("pending")
  createdAt       DateTime @default(now())
  book            Book     @relation(fields: [bookId], references: [id], onDelete: Cascade)

  @@unique([bookId, pageIndex])
}
```

```sql
ALTER TABLE "Page" ADD COLUMN "imageStorageKey" TEXT;
```

**Step 4: Run test to keep the failure localized**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-response.test.ts`
Expected: Still FAIL, but only because URL resolution is not implemented yet.

**Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/__tests__/book-response.test.ts
git commit -m "feat: add canonical page image storage key"
```

### Task 2: Introduce the Storage Abstraction and Local Driver

**Files:**
- Create: `src/lib/storage/bookAssetStorage.ts`
- Create: `src/lib/storage/localBookAssetStorage.ts`
- Create: `src/lib/storage/index.ts`
- Create: `src/__tests__/local-book-asset-storage.test.ts`

**Step 1: Write the failing storage contract tests**

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("localBookAssetStorage", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "ehon-storage-"));
    process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("saves bytes and returns a stable storageKey", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(root);

    const result = await storage.savePageImage({
      bookId: "book_1",
      pageId: "page_1",
      bytes: Buffer.from("png-bytes"),
      contentType: "image/png",
    });

    expect(result.storageKey).toBe("books/book_1/pages/page_1.png");
    expect(fs.existsSync(path.join(root, "public", result.storageKey))).toBe(true);
  });

  it("resolves a public URL from storageKey", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(root);

    expect(storage.resolvePageImageUrl("books/book_1/pages/page_1.png")).toBe(
      "/books/book_1/pages/page_1.png"
    );
  });

  it("deletes book assets idempotently", async () => {
    const { createLocalBookAssetStorage } = await import("@/lib/storage/localBookAssetStorage");
    const storage = createLocalBookAssetStorage(root);

    await storage.deleteBookAssets("book_missing");
    await expect(storage.deleteBookAssets("book_missing")).resolves.toBeUndefined();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/local-book-asset-storage.test.ts`
Expected: FAIL because the storage modules do not exist yet.

**Step 3: Write the minimal abstraction**

```ts
export interface SavePageImageInput {
  bookId: string;
  pageId: string;
  bytes: Buffer;
  contentType: string;
}

export interface SavePageImageResult {
  storageKey: string;
}

export interface BookAssetStorage {
  savePageImage(input: SavePageImageInput): Promise<SavePageImageResult>;
  resolvePageImageUrl(storageKey: string): string;
  deleteBookAssets(bookId: string): Promise<void>;
}
```

```ts
export function createLocalBookAssetStorage(appRoot: string): BookAssetStorage {
  return {
    async savePageImage({ bookId, pageId, bytes }) {
      const storageKey = `books/${bookId}/pages/${pageId}.png`;
      const absolutePath = path.join(appRoot, "public", storageKey);
      fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
      fs.writeFileSync(absolutePath, bytes);
      return { storageKey };
    },
    resolvePageImageUrl(storageKey) {
      return `/${storageKey}`;
    },
    async deleteBookAssets(bookId) {
      const absoluteDir = path.join(appRoot, "public", "books", bookId);
      fs.rmSync(absoluteDir, { recursive: true, force: true });
    },
  };
}
```

```ts
const driver = process.env.BOOK_STORAGE_DRIVER ?? "local";

if (driver !== "local") {
  throw new Error(`Unsupported BOOK_STORAGE_DRIVER: ${driver}`);
}

export const bookAssetStorage = createLocalBookAssetStorage(process.cwd());
```

**Step 4: Run tests to verify they pass**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/local-book-asset-storage.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/storage src/__tests__/local-book-asset-storage.test.ts
git commit -m "feat: add local book asset storage abstraction"
```

### Task 3: Route Image Generation Through Storage

**Files:**
- Modify: `src/lib/geminiImage.ts`
- Modify: `src/types/index.ts`
- Create: `src/__tests__/gemini-image-storage.test.ts`

**Step 1: Write the failing generation test**

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/storage", () => ({
  bookAssetStorage: {
    savePageImage: vi.fn().mockResolvedValue({
      storageKey: "books/book_1/pages/page_1.png",
    }),
  },
}));

describe("generateBookImages", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("stores imageStorageKey instead of writing imagePath for successful pages", async () => {
    const updateMany = vi.fn().mockResolvedValue({});
    vi.doMock("@/lib/prisma", () => ({
      prisma: {
        page: { updateMany },
        book: { update: vi.fn().mockResolvedValue({}) },
      },
    }));

    const { generateBookImages } = await import("@/lib/geminiImage");
    await generateBookImages("book_1", [{ pageIndex: 0, imagePrompt: "prompt" }]);

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          imageStorageKey: "books/book_1/pages/page_1.png",
        }),
      })
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/gemini-image-storage.test.ts`
Expected: FAIL because `geminiImage` still writes with `fs` and stores `imagePath`.

**Step 3: Implement the minimal write-path change**

```ts
const result = await bookAssetStorage.savePageImage({
  bookId,
  pageId: pageRecord.id,
  bytes: buffer,
  contentType: "image/png",
});

await prisma.page.update({
  where: { id: pageRecord.id },
  data: {
    imageStorageKey: result.storageKey,
    imageStatus: "completed",
  },
});
```

Keep failure handling unchanged except that failed pages should leave `imageStorageKey` untouched and continue to set placeholder legacy `imagePath` only if the UI still needs it.

**Step 4: Run test to verify it passes**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/gemini-image-storage.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/geminiImage.ts src/types/index.ts src/__tests__/gemini-image-storage.test.ts
git commit -m "feat: persist canonical storage keys for generated pages"
```

### Task 4: Make Read Paths Resolve URLs From Storage

**Files:**
- Modify: `src/lib/bookResponse.ts`
- Modify: `src/app/api/books/route.ts`
- Modify: `src/app/library/page.tsx`
- Modify: `src/app/api/share/[uuid]/route.ts`
- Modify: `src/app/api/share/shelf/[uuid]/route.ts`
- Modify: `src/app/shelf/[shareUuid]/page.tsx`
- Modify: `src/__tests__/book-route.test.ts`
- Modify: `src/__tests__/shelf-api.test.ts`
- Create: `src/__tests__/book-response.test.ts`

**Step 1: Extend the failing response tests**

```ts
it("falls back to legacy imagePath when imageStorageKey is absent", () => {
  const response = toBookResponse({
    id: "book_1",
    title: "思い出",
    illustrationStyle: "storybook",
    status: "completed",
    createdAt: new Date("2026-04-21T00:00:00.000Z"),
    pages: [
      {
        id: "page_1",
        pageIndex: 0,
        text: "表紙",
        imagePath: "/books/book_1/page-00.png",
        imageStorageKey: null,
        imageStatus: "completed",
      },
    ],
  });

  expect(response.pages[0].imagePath).toBe("/books/book_1/page-00.png");
});
```

Add API assertions that cover images and page images come from resolved `storageKey` values.

**Step 2: Run tests to verify they fail**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-response.test.ts src/__tests__/book-route.test.ts src/__tests__/shelf-api.test.ts`
Expected: FAIL because read paths still select and return raw `imagePath`.

**Step 3: Implement the minimal read-path resolution**

```ts
import { bookAssetStorage } from "@/lib/storage";

type PageLike = {
  id: string;
  pageIndex: number;
  text: string;
  imagePath: string | null;
  imageStorageKey?: string | null;
  imageStatus: string;
};

export function toPageResponse(page: PageLike) {
  const imageUrl = page.imageStorageKey
    ? bookAssetStorage.resolvePageImageUrl(page.imageStorageKey)
    : page.imagePath;

  return {
    id: page.id,
    pageIndex: page.pageIndex,
    text: page.text,
    imagePath: imageUrl,
    imageStatus: page.imageStatus,
  };
}
```

Update cover-image queries to select `imageStorageKey` alongside `imagePath`, then resolve in the mapper layer.

**Step 4: Run tests to verify they pass**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-response.test.ts src/__tests__/book-route.test.ts src/__tests__/shelf-api.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/bookResponse.ts src/app/api/books/route.ts src/app/library/page.tsx src/app/api/share/[uuid]/route.ts src/app/api/share/shelf/[uuid]/route.ts src/app/shelf/[shareUuid]/page.tsx src/__tests__/book-route.test.ts src/__tests__/shelf-api.test.ts src/__tests__/book-response.test.ts
git commit -m "feat: resolve book image URLs through storage"
```

### Task 5: Route Book Deletion Through Storage and Preserve Legacy Cleanup

**Files:**
- Modify: `src/app/api/books/[bookId]/route.ts`
- Modify: `src/__tests__/book-route.test.ts`

**Step 1: Write the failing delete-path test**

```ts
it("deletes book assets through the storage abstraction", async () => {
  const deleteBookAssets = vi.fn().mockResolvedValue(undefined);
  vi.doMock("@/lib/storage", () => ({
    bookAssetStorage: { deleteBookAssets },
  }));

  const { DELETE } = await import("@/app/api/books/[bookId]/route");
  const response = await DELETE(new Request("http://localhost/api/books/book_1", {
    method: "DELETE",
  }), {
    params: { bookId: "book_1" },
  });

  expect(response.status).toBe(200);
  expect(deleteBookAssets).toHaveBeenCalledWith("book_1");
});
```

**Step 2: Run test to verify it fails**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-route.test.ts`
Expected: FAIL because the route still calls `fs.rmSync`.

**Step 3: Implement the minimal delete-path change**

```ts
await bookAssetStorage.deleteBookAssets(params.bookId);
await prisma.book.delete({ where: { id: params.bookId } });
```

Do not remove the legacy local-folder cleanup behavior from the local driver.

**Step 4: Run test to verify it passes**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-route.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/books/[bookId]/route.ts src/__tests__/book-route.test.ts
git commit -m "refactor: delete book assets through storage driver"
```

### Task 6: Harden Config Validation, Docs, and Verification

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Create: `src/__tests__/book-storage-config.test.ts`

**Step 1: Write the failing config test**

```ts
import { describe, expect, it, vi } from "vitest";

describe("book storage config", () => {
  it("throws for unsupported BOOK_STORAGE_DRIVER", async () => {
    vi.stubEnv("BOOK_STORAGE_DRIVER", "remote");
    await expect(import("@/lib/storage")).rejects.toThrow(
      "Unsupported BOOK_STORAGE_DRIVER: remote"
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-storage-config.test.ts`
Expected: FAIL until the config module is exercised under test.

**Step 3: Implement the minimal docs/config cleanup**

```env
BOOK_STORAGE_DRIVER="local"
```

```md
- Book page assets now persist a canonical `imageStorageKey`.
- The local driver still serves assets from `public/books/...`.
- Remote storage is not implemented yet; unsupported drivers fail fast.
```

**Step 4: Run focused verification**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/local-book-asset-storage.test.ts src/__tests__/gemini-image-storage.test.ts src/__tests__/book-response.test.ts src/__tests__/book-route.test.ts src/__tests__/shelf-api.test.ts src/__tests__/book-storage-config.test.ts`
Expected: PASS

Run: `node .\node_modules\typescript\bin\tsc --noEmit`
Expected: PASS, but if the current environment still OOMs, record that as an environmental blocker rather than a product failure.

**Step 5: Commit**

```bash
git add .env.example README.md src/__tests__/book-storage-config.test.ts
git commit -m "docs: describe storage driver contract and validation"
```

### Release Checklist

**Files:**
- Inspect: `src/lib/geminiImage.ts`
- Inspect: `src/lib/storage/index.ts`
- Inspect: `src/lib/bookResponse.ts`
- Inspect: `src/app/api/books/[bookId]/route.ts`
- Inspect: `src/app/api/share/[uuid]/route.ts`

**Step 1: Verify write/delete paths**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/local-book-asset-storage.test.ts src/__tests__/gemini-image-storage.test.ts src/__tests__/book-route.test.ts`
Expected: PASS

**Step 2: Verify read-path compatibility**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-response.test.ts src/__tests__/shelf-api.test.ts`
Expected: PASS

**Step 3: Verify config behavior**

Run: `node .\node_modules\vitest\vitest.mjs run src/__tests__/book-storage-config.test.ts`
Expected: PASS

**Step 4: Verify type safety**

Run: `node .\node_modules\typescript\bin\tsc --noEmit`
Expected: PASS, or document the current Node/V8 OOM if it still reproduces.

**Step 5: Prepare release note**

```md
- Book page images now persist a canonical storage key instead of relying on raw public URLs.
- Existing books continue to render through a legacy fallback while new generations use the storage abstraction.
- Book asset writes and deletes are now routed through the storage driver boundary.
```
