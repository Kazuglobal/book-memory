import { test, expect } from "@playwright/test";
import {
  isLocalApp,
  isLocalD1Available,
  seedShelfWithBook,
  type SeededShelfBook,
} from "./support/localD1";

test.use({ locale: "ja-JP" });
// A cold `next dev` compiles /generate, /book and /shelf on first visit.
test.use({ actionTimeout: 30_000 });
const slowExpect = expect.configure({ timeout: 30_000 });

// E2E for the generation tail of checkout -> generation -> reader -> shelf,
// against local D1 (no Gemini, no Stripe). The rows are the ones
// processPayment leaves behind after a successful generation; the owner
// cookie comes from the dev-only `GET /api/dev/simulate-payment?claim=`,
// which mirrors /checkout/success and needs no owner secret in the test.
//
//   - owner opens /generate/[bookId] for a COMPLETED book -> redirected to
//     the reader at /book/[bookId], which renders the book.
//   - the reader offers the way to everyone's books on the shelf (F-4+),
//     and the owner's own book is listed there.
//   - a visitor WITHOUT the owner cookie is denied (notFound).
test.describe("generation tail (local D1)", () => {
  test.skip(!isLocalApp(), "requires a local app bound to local D1");
  test.skip(!isLocalD1Available(), "local D1 is not available");

  let seeded: SeededShelfBook;

  test.beforeEach(() => {
    seeded = seedShelfWithBook();
  });

  test.afterEach(() => {
    seeded?.cleanup();
  });

  test("owner goes from /generate to the reader, then to everyone's shelf", async ({
    page,
  }) => {
    test.setTimeout(180_000);

    // Sets the owner cookie and redirects to /generate/[bookId].
    await page.goto(`/api/dev/simulate-payment?claim=${seeded.bookId}`);

    // Completed books redirect /generate -> /book.
    await slowExpect(page).toHaveURL(new RegExp(`/book/${seeded.bookId}$`));
    await slowExpect(
      page.getByRole("heading", { name: seeded.bookTitle }).first(),
    ).toBeVisible();

    // F-4+: straight from the finished book to the shelf.
    const shelfLink = page.getByRole("link", {
      name: `『${seeded.shelfName}』の本棚でみんなの本を見る →`,
    });
    await slowExpect(shelfLink).toBeVisible();
    // The shelf CTA is the first thing the owner sees, without scrolling.
    await expect(shelfLink).toBeInViewport();

    // The owner page scrolls like a document: the share settings sit below
    // the book, not stacked behind it (the shared reader's locked layout).
    const shareHeading = page.getByRole("heading", { name: "家族に共有する" });
    await shareHeading.scrollIntoViewIfNeeded();
    await expect(shareHeading).toBeInViewport();
    const shareHeadingOnTop = await shareHeading.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit !== null && el.contains(hit);
    });
    expect(shareHeadingOnTop).toBe(true);

    await shelfLink.click();

    await slowExpect(page).toHaveURL(
      new RegExp(`/shelf/${seeded.shelfShareUuid}$`),
    );
    // The always-present accessible list links every displayed book.
    await slowExpect(
      page.locator(`a[href="/share/${seeded.shareUuid}"]`).first(),
    ).toBeAttached();
  });

  test("a visitor without the owner cookie is denied access to /generate", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const response = await page.goto(`/generate/${seeded.bookId}`);

    // Server-side notFound() for non-owners — never the book content.
    expect(response?.status()).toBe(404);
    await expect(page.getByText(seeded.bookTitle)).toHaveCount(0);
  });
});
