import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";

// Audit Phase 4 — E2E for the generation tail of the checkout -> generation ->
// share path. The pre-checkout funnel (interview/style/plan) and the
// generate/book pages are all SERVER components that read Prisma and check an
// owner cookie, and the Checkout step itself is Stripe's hosted page — none of
// which can be exercised with client-side request mocking. So this is a
// DB-backed test against the QA fixture (`npm run qa:book-data`) and skips
// itself when no database is reachable, exactly like the share DB layer.
//
// It covers the deterministic, in-repo part of "generation finished -> reader":
//   - owner opens /generate/[bookId] for a COMPLETED book -> redirected to the
//     reader at /book/[bookId], which renders the book.
//   - a visitor WITHOUT the owner cookie is denied (notFound), proving the
//     server-side ownership gate.

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

// Must match scripts/prepare-book-qa-data.mjs.
const SHARE_UUID = "11111111-2222-4333-8444-555555555555";
const BOOK_ID = "qa_production_like_book";
const OWNER_SALT = "qa_book_owner_salt";
const BOOK_TITLE = "夕暮れの体育館と約束";

// Mirrors signBookOwnerToken() in the QA seed and lib/ownershipSigning.
function bookOwnerCookie(): { name: string; value: string } {
  const secret = process.env.BOOK_OWNER_SECRET?.trim() || "dev-book-owner-secret";
  const value = createHmac("sha256", secret)
    .update(`${BOOK_ID}:${OWNER_SALT}`)
    .digest("hex");
  return { name: `ehon_owner_${BOOK_ID}`, value };
}

test.describe("generation tail (seeded database)", () => {
  let dbReady = false;

  test.beforeAll(async ({ request }) => {
    // The seed creates both the share link and the book; the unauthenticated
    // share API is a clean readiness probe for the whole fixture.
    const res = await request.get(`/api/share/${SHARE_UUID}`);
    dbReady = res.ok();
  });

  test("owner is taken from /generate to the reader for a completed book", async ({ context, page }) => {
    test.skip(
      !dbReady,
      "No reachable seeded fixture. Start the database and run `npm run qa:book-data`, then re-run."
    );

    const cookie = bookOwnerCookie();
    await context.addCookies([{ ...cookie, url: BASE_URL }]);

    await page.goto(`/generate/${BOOK_ID}`);

    // Completed books redirect /generate -> /book.
    await expect(page).toHaveURL(new RegExp(`/book/${BOOK_ID}$`));
    await expect(page.getByText(BOOK_TITLE)).toBeVisible();
  });

  test("a visitor without the owner cookie is denied access to /generate", async ({ page }) => {
    test.skip(!dbReady, "Requires a reachable database (see above).");

    const response = await page.goto(`/generate/${BOOK_ID}`);

    // Server-side notFound() for non-owners — never the book content.
    expect(response?.status()).toBe(404);
    await expect(page.getByText(BOOK_TITLE)).toHaveCount(0);
  });
});
