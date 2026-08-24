import { test, expect } from "@playwright/test";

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
//  2. "share critical path (seeded DB)" — the real end-to-end path against a
//     seeded database (`npm run qa:book-data`). Skips itself when no DB is
//     reachable, so it never produces false failures in DB-less environments
//     while still gating the full path in CI.

const SHARE_UUID = "11111111-2222-4333-8444-555555555555";
const MISSING_UUID = "99999999-2222-4333-8444-555555555555";

// Mirrors the QA fixture (scripts/prepare-book-qa-data.mjs) so both layers
// assert the same visible strings.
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

test.describe("share critical path (seeded database)", () => {
  let dbReady = false;

  test.beforeAll(async ({ request }) => {
    // The public share API is unauthenticated — a clean probe of the full path.
    const res = await request.get(`/api/share/${SHARE_UUID}`);
    dbReady = res.ok();
  });

  test("an anonymous visitor can open a public shared book end-to-end", async ({ page }) => {
    test.skip(
      !dbReady,
      "No reachable seeded share found. Start the database and run `npm run qa:book-data`, then re-run."
    );

    await page.goto(`/share/${SHARE_UUID}`);

    await expect(page.getByText(FIXTURE_AUTHOR_HEADER)).toBeVisible();
    await expect(page.getByRole("heading", { name: FIXTURE_TITLE })).toBeVisible();
    await expect(page.getByRole("button", { name: "つぎ" })).toBeVisible();
  });

  test("an unpublished or missing share URL is not readable", async ({ page }) => {
    test.skip(!dbReady, "Requires a reachable database (see above).");

    await page.goto(`/share/${MISSING_UUID}`);

    // No book content — the page shows the error state instead of a title.
    await expect(page.getByRole("link", { name: "トップページへ" })).toBeVisible();
    await expect(page.getByText(FIXTURE_AUTHOR_HEADER)).toHaveCount(0);
  });
});
