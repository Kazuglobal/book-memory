import { test, expect } from "@playwright/test";
import {
  isLocalApp,
  isLocalD1Available,
  seedShelfWithBook,
  type SeededShelfBook,
} from "./support/localD1";

// ロケールを固定する。Playwright の chromium は既定が en-US なので、
// 指定しないとアプリが英語で描かれ、下の日本語の accessible name が
// すべて「要素が無い」で落ちる。
test.use({ locale: "ja-JP" });

// Audit Phase 4 — E2E for the share critical path: an anonymous visitor opens a
// public share URL and can read the book; an unavailable share fails gracefully.
//
// Two layers:
//  1. "share page" — drives the page with a mocked /api/share response. Needs
//     only the dev server, so it always runs and guards the page <-> API <->
//     viewer wiring + error handling.
//  2. "share critical path (local D1)" — the real end-to-end path against rows
//     seeded into local D1 (e2e/support/localD1.ts). Skips itself only when the
//     app under test is not the local dev server or local D1 is unavailable.

const SHARE_UUID = "11111111-2222-4333-8444-555555555555";
const MISSING_UUID = "99999999-2222-4333-8444-555555555555";

// Visible strings for the mocked layer (the local D1 layer seeds its own).
const FIXTURE_TITLE = "夕暮れの体育館と約束";
const FIXTURE_AUTHOR_HEADER = "QA Readerさんのおもいで";

test.describe("share page (mocked API — no database required)", () => {
  test("an anonymous visitor sees the shared book", async ({ page }) => {
    await page.route("**/api/share/*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            book: {
              id: "bk_mock",
              title: FIXTURE_TITLE,
              authorName: "QA Reader",
              pages: [
                {
                  id: "p0",
                  pageIndex: 0,
                  text: "夕暮れの体育館に、なつかしい声がひびきました。",
                  imagePath: "/lp/reunion-party-crop.png",
                  imageStatus: "completed",
                },
                {
                  id: "p1",
                  pageIndex: 1,
                  text: "古いアルバムを開くと、忘れていた約束が光りました。",
                  imagePath: "/lp/reunion-party-crop.png",
                  imageStatus: "completed",
                },
              ],
            },
            navigation: null,
          },
        }),
      })
    );

    await page.goto(`/share/${SHARE_UUID}`);

    // Share-page header (rendered outside the viewer) proves the book loaded.
    await expect(page.getByText(FIXTURE_AUTHOR_HEADER)).toBeVisible();
    // The cover shows the title, and the viewer's page control is present.
    await expect(page.getByRole("heading", { name: FIXTURE_TITLE })).toBeVisible();
    await expect(page.getByRole("button", { name: "つぎ" })).toBeVisible();
  });

  test("shows a friendly error and a way home when the share is unavailable", async ({ page }) => {
    await page.route("**/api/share/*", (route) =>
      route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ success: false, error: "絵本が見つかりませんでした" }),
      })
    );

    await page.goto(`/share/${MISSING_UUID}`);

    await expect(page.getByText("絵本が見つかりませんでした")).toBeVisible();
    await expect(page.getByRole("link", { name: "トップページへ" })).toBeVisible();
  });
});

test.describe("share critical path (local D1)", () => {
  test.skip(!isLocalApp(), "requires a local app bound to local D1");
  test.skip(!isLocalD1Available(), "local D1 is not available");
  test.use({ actionTimeout: 30_000 });
  const slowExpect = expect.configure({ timeout: 30_000 });

  let seeded: SeededShelfBook;

  test.beforeEach(() => {
    seeded = seedShelfWithBook();
  });

  test.afterEach(() => {
    seeded?.cleanup();
  });

  test("an anonymous visitor can open a public shared book end-to-end", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/share/${seeded.shareUuid}`);

    await slowExpect(page.getByText(`${seeded.authorName}さんのおもいで`)).toBeVisible();
    await slowExpect(page.getByRole("heading", { name: seeded.bookTitle })).toBeVisible();
    await slowExpect(page.getByRole("button", { name: "つぎ" })).toBeVisible();

    // 10b-1: the shelf URL leads to the join link (and prepaid pack seats), so
    // an anonymous visitor of one book's share URL never gets it.
    await expect(
      page.getByRole("link", { name: /の本棚でみんなの本を見る/ }),
    ).toHaveCount(0);
  });

  test("the book's owner gets the way back to everyone's shelf (F-4+)", async ({ page }) => {
    test.setTimeout(120_000);
    // Owner cookie via the dev-only claim route (mirrors /checkout/success).
    await page.goto(`/api/dev/simulate-payment?claim=${seeded.bookId}`);
    await slowExpect(page).toHaveURL(new RegExp(`/book/${seeded.bookId}$`));

    await page.goto(`/share/${seeded.shareUuid}`);
    await slowExpect(
      page.getByRole("link", { name: `『${seeded.shelfName}』の本棚でみんなの本を見る →` }),
    ).toHaveAttribute("href", `/shelf/${seeded.shelfShareUuid}`);
  });

  // 2026-12-05: a visitor who opened a book from the shelf and went on to its
  // share page (「いいね・かんそう」) had no way back. The page offers one from
  // document.referrer (shelfReferrer.ts) — this walks the real navigation, so a
  // shelf link that stops sending the referrer (rel="noreferrer", next/link)
  // fails here. The visitor holds no cookie: the API still names no shelf.
  test("a visitor who opened the book from the shelf can go back to it", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/shelf/${seeded.shelfShareUuid}`);

    await page.getByTestId("shelf-archive-open").click({ timeout: 30_000 });
    const sheet = page.getByTestId("shelf-archive-sheet");
    await expect(sheet).toHaveAttribute("open", "");
    await sheet.getByRole("link", { name: "いいね・かんそう" }).click();

    await slowExpect(page).toHaveURL(new RegExp(`/share/${seeded.shareUuid}$`));
    await slowExpect(page.getByText(`${seeded.authorName}さんのおもいで`)).toBeVisible();
    await expect(page.getByRole("link", { name: /の本棚でみんなの本を見る/ })).toHaveCount(0);
    const back = page.getByRole("link", { name: "本棚へもどる" });
    await expect(back).toHaveAttribute("href", `/shelf/${seeded.shelfShareUuid}`);

    await back.click();
    await slowExpect(page).toHaveURL(new RegExp(`/shelf/${seeded.shelfShareUuid}$`));
    await slowExpect(page.getByTestId("shelf-archive-open")).toBeVisible();
  });

  test("a visitor who came straight to the share URL gets no way to the shelf", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/share/${seeded.shareUuid}`);
    await slowExpect(page.getByText(`${seeded.authorName}さんのおもいで`)).toBeVisible();
    await expect(page.getByRole("link", { name: "本棚へもどる" })).toHaveCount(0);
  });

  test("an unpublished or missing share URL is not readable", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/share/${MISSING_UUID}`);

    // No book content — the page shows the error state instead of a title.
    await slowExpect(page.getByRole("link", { name: "トップページへ" })).toBeVisible();
    await expect(page.getByText(seeded.bookTitle)).toHaveCount(0);
  });
});
