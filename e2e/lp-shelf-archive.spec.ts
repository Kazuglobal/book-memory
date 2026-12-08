import { test, expect, type Page } from "@playwright/test";

// The landing page embeds the real curved shelf archive (ShelfArchive, pure CSS
// 3D — no WebGL, no DB, no API calls): the hero auto-advances through sample
// books, opens the real BookDetailSheet + ShelfInlineReader in place, and the
// shared-shelf section switches classes cleanly on desktop and mobile.

test.use({
  locale: "ja-JP",
  actionTimeout: 30_000,
});
test.describe.configure({ timeout: 120_000 });

const HERO = ".omoide-hero-shelf";
const SECTION = "#shelf";

async function openLp(page: Page, path = "/") {
  const shareRequests: string[] = [];
  const consoleErrors: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/share/")) shareRequests.push(request.url());
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  await page.goto(path, { waitUntil: "domcontentloaded" });
  return { shareRequests, consoleErrors };
}

test("the hero shows the real curved shelf animating, stops on demand, and reads a sample book without API calls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 860 });
  const { shareRequests, consoleErrors } = await openLp(page);

  const hero = page.locator(HERO);
  await expect(hero.locator("[data-ready='true']")).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator("canvas")).toHaveCount(0);

  // Starts on the middle book (No.04 プログラマーの夜) and auto-advances to No.05 花屋を始めた朝.
  const caption = hero.getByTestId("shelf-archive-caption");
  const slider = hero.getByRole("slider", { name: "巻数の目盛り" });
  await expect(caption).toContainText("花屋を始めた朝", { timeout: 10_000 });
  await expect(slider).toHaveAttribute("aria-valuenow", "5");

  // Stop auto-play explicitly (WCAG 2.2.2).
  await hero.getByTestId("shelf-archive-stop-autoplay").click();
  await expect(hero.getByTestId("shelf-archive-stop-autoplay")).toHaveCount(0);

  // Open detail sheet from the centered cover's play ring and read in place.
  await hero.getByTestId("shelf-archive-open").click();
  const sheet = hero.getByTestId("shelf-archive-sheet");
  await expect(sheet).toHaveAttribute("open", "");
  await expect(sheet.getByRole("heading", { name: "花屋を始めた朝" })).toBeVisible();
  await expect(sheet.getByTestId("shelf-archive-excerpt")).toContainText("小さな店からのスタート");

  await sheet.getByTestId("shelf-archive-read").click();
  await expect(sheet.getByTestId("shelf-inline-reader")).toBeVisible();

  // Close sheet and return cleanly to the LP without leaving `/`.
  await sheet.getByTestId("shelf-archive-sheet-close").click();
  await expect(sheet).not.toHaveAttribute("open", "", { timeout: 5_000 });
  expect(new URL(page.url()).pathname).toBe("/");

  await expect(hero.locator('a[href^="/share/"]')).toHaveCount(0);
  expect(shareRequests).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("the shared-shelf section switches classes on the curved shelf archive", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 });
  await openLp(page);

  const section = page.locator(SECTION);
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator("[data-ready='true']")).toHaveCount(1, { timeout: 30_000 });

  const caption = section.getByTestId("shelf-archive-caption");
  await expect(caption).toContainText("消防士の出動");

  await section.getByRole("button", { name: /3年B組/ }).click();
  await expect(section.getByRole("button", { name: /3年B組/ })).toHaveAttribute("aria-pressed", "true");
  await expect(caption).toContainText("自動車整備士");

  await section.getByRole("button", { name: /3年C組/ }).click();
  await expect(caption).toContainText("ITエンジニアの日々");
});

test("keeps the LP curved shelves inside the viewport on mobile without overflow", async ({
  browser,
  baseURL,
  ignoreHTTPSErrors,
}) => {
  const context = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors,
    locale: "ja-JP",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  try {
    await openLp(page);
    const hero = page.locator(HERO);
    await expect(hero.locator("[data-ready='true']")).toHaveCount(1, { timeout: 30_000 });

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);

    const slider = hero.getByRole("slider");
    await slider.press("Home");
    await expect(slider).toHaveAttribute("aria-valuenow", "1");
    await slider.press("PageUp");
    await expect(slider).toHaveAttribute("aria-valuenow", "6");
    await slider.press("ArrowLeft");
    await expect(hero.getByTestId("shelf-archive-caption")).toContainText("花屋を始めた朝");

    // Open the illustrated sample and check all four page turns.
    await hero.getByTestId("shelf-archive-open").tap();
    const sheet = hero.getByTestId("shelf-archive-sheet");
    await expect(sheet).toHaveAttribute("open", "");
    await sheet.getByTestId("shelf-archive-read").tap();
    const next = sheet.getByRole("button", { name: "つぎ", exact: true });
    const art = sheet.locator(".book-viewer__stage .mobile-book-page__art");
    const picture = art.locator(".page-photo__image");
    for (let pageNumber = 1; pageNumber <= 4; pageNumber++) {
      await next.tap();
      await expect(sheet.locator(".book-viewer__page")).toHaveText(`${pageNumber} / 4`);
      await expect(picture).toHaveCSS("object-fit", "contain");
      await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
      await expect(art.locator(".page-photo__backdrop")).toBeHidden();
      await expect(sheet.locator(".book-viewer__stage .mobile-book-page__caption")).toBeInViewport();
      await expect(next).toBeInViewport();
    }
    await sheet.getByTestId("shelf-archive-sheet-close").tap();
    await expect(sheet).not.toHaveAttribute("open", "", { timeout: 5_000 });
  } finally {
    await context.close();
  }
});

test("renders the English LP curved shelves with English labels on /en", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 });
  await openLp(page, "/en");

  const hero = page.locator(HERO);
  await expect(hero.locator("[data-ready='true']")).toHaveCount(1, { timeout: 30_000 });
  await expect(hero).toContainText("Sample shelf");
  await expect(hero).toContainText("Picture-book shelf");
  await expect(hero.getByTestId("shelf-archive-caption")).toContainText("Opening a Flower Shop", {
    timeout: 10_000,
  });
});
