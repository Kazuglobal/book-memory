import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import {
  executeLocalD1,
  isLocalD1Available,
  resetLocalRateLimits,
  sqlText,
  testCuid,
} from "./support/localD1";

test.use({ locale: "ja-JP" });
// First hits on a cold `next dev` compile the API routes too (engagement took
// ~12s), so assertions get more headroom than the 5s default.
test.use({ actionTimeout: 30_000 });
const slowExpect = expect.configure({ timeout: 30_000 });

// DB-backed path against the local D1 database (no Gemini, no Stripe):
// organizer creates a shelf in the UI → the join link resolves → a completed
// book on that shelf gets comments → the organizer deletes one (review PR-3),
// while an anonymous visitor never sees delete controls.
test.describe("shelf organizer moderates share comments (local D1)", () => {
  // The shelf is created through the app but seeded into *local* D1, so the
  // app under test must be the local dev server bound to that database.
  test.skip(
    !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      process.env.E2E_BASE_URL ?? "http://localhost:3000",
    ),
    "requires a local app bound to local D1",
  );
  test.skip(!isLocalD1Available(), "local D1 is not available");

  test("creates a shelf, resolves the join link, and deletes a comment", async ({
    page,
    browser,
  }) => {
    // `next dev` compiles each route on first visit (shelf/new, join, share),
    // which alone can take longer than the 30s default on a cold server.
    test.setTimeout(180_000);
    // The shelf is created through the UI, which spends the real per-IP
    // shelf-creation budget (3 per 10 minutes); start each run from zero.
    resetLocalRateLimits(["shelf:create", "share:comment"]);
    const shelfName = `E2E本棚 ${Date.now()}`;

    await page.goto("/shelf/new");
    await page.locator("#shelf-name").fill(shelfName);
    await page.locator("#shelf-terms-consent").check();
    const created = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/shelves") &&
        response.request().method() === "POST",
    );
    await page.locator("button[type=submit]").click();
    const createdJson = await (await created).json();
    expect(createdJson.success).toBe(true);
    const shelf = createdJson.data.shelf as {
      id: string;
      joinToken: string;
    };
    await slowExpect(page.getByText("本棚ができました")).toBeVisible();

    const now = new Date().toISOString();
    const interviewId = testCuid();
    const bookId = testCuid();
    const keepCommentId = testCuid();
    const deleteCommentId = testCuid();
    const shareUuid = randomUUID();

    try {
      await page.goto(`/join/${shelf.joinToken}`);
      await slowExpect(page.getByText(shelfName).first()).toBeVisible();

      executeLocalD1(
        [
          `INSERT INTO Interview (id, status, shelfId, authorName, updatedAt) VALUES (${sqlText(interviewId)}, 'completed', ${sqlText(shelf.id)}, 'E2E Reader', ${sqlText(now)})`,
          `INSERT INTO Book (id, interviewId, title, authorName, status, updatedAt) VALUES (${sqlText(bookId)}, ${sqlText(interviewId)}, 'E2Eのおもいで', 'E2E Reader', 'completed', ${sqlText(now)})`,
          `INSERT INTO Page (id, bookId, pageIndex, text, imageStatus) VALUES (${sqlText(testCuid())}, ${sqlText(bookId)}, 0, '夕暮れの体育館に、なつかしい声がひびきました。', 'failed')`,
          // Displayed on the shelf: organizer moderation requires a ShelfBook row.
          `INSERT INTO ShelfBook (id, shelfId, bookId) VALUES (${sqlText(testCuid())}, ${sqlText(shelf.id)}, ${sqlText(bookId)})`,
          `INSERT INTO ShareLink (id, bookId, uuid, isPublic, expiresAt) VALUES (${sqlText(testCuid())}, ${sqlText(bookId)}, ${sqlText(shareUuid)}, 1, '2099-12-31T00:00:00.000+00:00')`,
          `INSERT INTO BookComment (id, bookId, displayName, body, createdAt) VALUES (${sqlText(keepCommentId)}, ${sqlText(bookId)}, '佐藤', 'また読み返したいです', ${sqlText(now)})`,
          `INSERT INTO BookComment (id, bookId, displayName, body, createdAt) VALUES (${sqlText(deleteCommentId)}, ${sqlText(bookId)}, '荒らし', '消されるべきコメント', ${sqlText(now)})`,
        ].join("; "),
      );

      // Anonymous visitor: comments are readable, delete controls are absent.
      const visitor = await browser.newContext({ locale: "ja-JP" });
      const visitorPage = await visitor.newPage();
      await visitorPage.goto(`/share/${shareUuid}`);
      await visitorPage.getByTitle("コメント").click();
      await slowExpect(
        visitorPage.getByText("消されるべきコメント"),
      ).toBeVisible();
      await slowExpect(
        visitorPage.getByRole("button", { name: /コメントを削除/ }),
      ).toHaveCount(0);
      await visitor.close();

      // Organizer (shelf owner cookie from the creation above) deletes one.
      await page.goto(`/share/${shareUuid}`);
      await page.getByTitle("コメント").click();
      await slowExpect(page.getByText("消されるべきコメント")).toBeVisible();
      // Deleting asks in the page first (UX queue C-5 replaced window.confirm).
      await page
        .getByRole("button", { name: "荒らしさんのコメントを削除" })
        .click();
      await page.getByRole("group", { name: "削除" }).getByRole("button", { name: "削除" }).click();
      await slowExpect(page.getByText("コメントを削除しました")).toBeVisible();
      await slowExpect(page.getByText("消されるべきコメント")).toHaveCount(0);

      await page.reload();
      await page.getByTitle("コメント").click();
      await slowExpect(page.getByText("また読み返したいです")).toBeVisible();
      await slowExpect(page.getByText("消されるべきコメント")).toHaveCount(0);

      const remaining = executeLocalD1<{ id: string }>(
        `SELECT id FROM BookComment WHERE bookId = ${sqlText(bookId)}`,
      );
      expect(remaining.map((row) => row.id)).toEqual([keepCommentId]);
    } finally {
      executeLocalD1(
        [
          `DELETE FROM ShelfBook WHERE bookId = ${sqlText(bookId)}`,
          `DELETE FROM Book WHERE id = ${sqlText(bookId)}`,
          `DELETE FROM Interview WHERE id = ${sqlText(interviewId)}`,
          `DELETE FROM Shelf WHERE id = ${sqlText(shelf.id)}`,
        ].join("; "),
      );
    }
  });
});
