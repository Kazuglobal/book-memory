import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { executeLocalD1, isLocalApp, isLocalD1Available, seedShelfWithBook, sqlText } from "./support/localD1";

test.use({ locale: "ja-JP", viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

test("an owner can save a profile and readers can open it through a live share", async ({ page, browser, baseURL }) => {
  test.skip(!isLocalApp() || !isLocalD1Available(), "Requires the local development D1 database");
  const book = seedShelfWithBook();
  const viewer = await browser.newContext({ locale: "ja-JP", viewport: { width: 1100, height: 800 }, reducedMotion: "reduce" });
  const bookId = sqlText(book.bookId);
  const shareId = sqlText(book.shareUuid!);
  const profileApi = `/api/books/${book.bookId}/profile`;
  const sharePage = `/share/${book.shareUuid}`;
  const bio = "卒業後は仙台で暮らし、休日には山の写真を撮っています。";

  try {
    executeLocalD1(`UPDATE ShareLink SET isPublic=0 WHERE uuid=${shareId}`);
    const [{ ownerTokenSalt }] = executeLocalD1<{ ownerTokenSalt: string }>(`SELECT ownerTokenSalt FROM Book WHERE id=${bookId}`);
    const ownerToken = createHmac("sha256", process.env.BOOK_OWNER_SECRET?.trim() || "dev-book-owner-secret")
      .update(`${book.bookId}:${ownerTokenSalt}`).digest("hex");
    await page.context().addCookies([{ name: `ehon_owner_${book.bookId}`, value: ownerToken, url: baseURL! }]);

    const denied = await viewer.request.patch(new URL(profileApi, baseURL!).href, {
      headers: { Origin: new URL(baseURL!).origin },
      data: { bio: "visitor", position: "end", links: {} },
    });
    expect(denied.status()).toBe(404);

    await page.goto(`/book/${book.bookId}`);
    await page.getByRole("button", { name: "絵本を編集", exact: true }).click();
    await page.getByRole("button", { name: "プロフィールを編集" }).click();
    await page.getByLabel("近況や経歴（任意）").fill(bio);
    await page.getByLabel("掲載位置").selectOption("start");
    await page.getByLabel("Instagram").fill("https://www.instagram.com/alumni/");
    const [saved] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === "PATCH" && new URL(response.url()).pathname === profileApi),
      page.getByRole("button", { name: "保存", exact: true }).click(),
    ]);
    expect(saved.status()).toBe(200);

    // Reopen the book to verify the saved profile is loaded from D1.
    await page.reload();
    await page.getByRole("button", { name: "絵本を編集", exact: true }).click();
    await page.getByRole("button", { name: "つぎ", exact: true }).click();
    const ownerProfile = page.getByRole("region", { name: "プロフィール", exact: true });
    await expect(ownerProfile.getByText(bio)).toBeVisible();
    await expect(ownerProfile.getByRole("link", { name: "Instagram" })).toHaveAttribute("href", "https://www.instagram.com/alumni/");

    const viewerPage = await viewer.newPage();
    const privateShare = await viewer.request.get(new URL(`/api${sharePage}`, baseURL!).href);
    expect(privateShare.status()).toBe(403);
    expect(await privateShare.text()).not.toContain(bio);

    // Use a synthetic approved share state so this test does not call Gemini.
    executeLocalD1(`UPDATE ShareLink SET isPublic=1 WHERE uuid=${shareId}`);
    await viewerPage.goto(new URL(sharePage, baseURL!).href);
    await viewerPage.getByRole("button", { name: "つぎ", exact: true }).click();
    await expect(viewerPage.getByText(bio)).toBeVisible();
    await expect(viewerPage.getByRole("button", { name: "プロフィールを編集" })).toHaveCount(0);
    await viewerPage.getByRole("button", { name: "つぎ", exact: true }).click();
    await expect(viewerPage.getByText("夕暮れの体育館に、なつかしい声がひびきました。")).toBeVisible();

    await viewerPage.goto(new URL(`/shelf/${book.shelfShareUuid}`, baseURL!).href);
    await viewerPage.getByTestId("shelf-archive-open").click();
    await viewerPage.getByTestId("shelf-archive-read").click();
    await viewerPage.getByRole("button", { name: "つぎ", exact: true }).click();
    await expect(viewerPage.getByText(bio)).toBeVisible();

    const revoke = await page.request.patch(`/api/books/${book.bookId}/share`, {
      headers: { Origin: new URL(baseURL!).origin },
      data: { isPublic: false },
    });
    expect(revoke.status()).toBe(200);
    expect((await viewer.request.get(new URL(`/api${sharePage}`, baseURL!).href)).status()).toBe(403);
  } finally {
    await viewer.close();
    book.cleanup();
  }
});
