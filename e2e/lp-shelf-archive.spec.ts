import { test, expect, type Page } from "@playwright/test";

// The landing page embeds the real curved shelf archive (ShelfArchive, pure CSS
// 3D independent of the optional WebGL introduction). Users select sample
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

test("the sample shelf supports keyboard navigation and reads a sample book without API calls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 860 });
  const { shareRequests, consoleErrors } = await openLp(page);

  const hero = page.locator(HERO);
  await expect(hero.locator("[data-ready='true']")).toHaveCount(1, { timeout: 30_000 });
  await expect(hero.locator("canvas")).toHaveCount(0);

  // Starts on the middle book (No.04 プログラマーの夜) and advances on request to No.05 花屋を始めた朝.
  const caption = hero.getByTestId("shelf-archive-caption");
  const slider = hero.getByRole("slider", { name: "巻数の目盛り" });
  await slider.press("ArrowRight");
  await expect(caption).toContainText("花屋を始めた朝", { timeout: 10_000 });
  await expect(slider).toHaveAttribute("aria-valuenow", "5");

  // This section now stays still until the reader acts.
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
  await section.locator("summary").click();
  await expect(section.locator("[data-ready='true']")).toHaveCount(1, { timeout: 30_000 });

  const caption = section.getByTestId("shelf-archive-caption");
  await expect(caption).toContainText("消防士の出動");

  await section.getByRole("button", { name: /3年B組/ }).click();
  await expect(section.getByRole("button", { name: /3年B組/ })).toHaveAttribute("aria-pressed", "true");
  await expect(caption).toContainText("自動車整備士");

  await section.getByRole("button", { name: /3年C組/ }).click();
  await expect(caption).toContainText("ITエンジニアの日々");
});

test("shows complete cloth bindings in both the workshop and the shared row", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/", "/en"]) {
    await openLp(page, path);
    const section = page.locator(SECTION);
    await section.locator("summary").click();
    const bindings = section.locator(".sample-binding .shelf-binding");
    await expect(bindings).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [390, 1366]) {
      await page.setViewportSize({ width, height: 850 });
      await expect.poll(() => bindings.evaluateAll(covers => covers.every(cover => {
        const image = cover.querySelector("img");
        const title = cover.querySelector(".shelf-binding__title");
        return image && image.naturalWidth > image.naturalHeight &&
          getComputedStyle(image).objectFit === "contain" &&
          getComputedStyle(cover, "::before").backgroundImage.includes("book-foil.svg") &&
          title && title.scrollHeight <= title.clientHeight + 1;
      }))).toBe(true);
      expect(await section.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
  }
});

test("keeps the LP curved shelves inside the viewport on mobile without overflow", async ({ browser }) => {
  const context = await browser.newContext({
    locale: "ja-JP",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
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

    // Tap the play ring to open the sample book sheet on mobile.
    await hero.getByTestId("shelf-archive-open").tap();
    const sheet = hero.getByTestId("shelf-archive-sheet");
    await expect(sheet).toHaveAttribute("open", "");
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
  await hero.getByRole("slider").press("ArrowRight");
  await expect(hero.getByTestId("shelf-archive-caption")).toContainText("Opening a Flower Shop", {
    timeout: 10_000,
  });
});

test("the eight chapters support keyboard selection, a static cover and a skip link", async ({page}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({width: 390, height: 844});
  await openLp(page);
  const stage = page.locator(".memory-frame");
  await expect(stage).toHaveAttribute("data-static", "true");
  await expect(stage.locator("canvas")).toHaveCount(0);
  const chapters = stage.locator(".memory-timeline button");
  await expect(chapters).toHaveCount(8);
  for (let i = 0; i < 8; i++) {
    await chapters.nth(i).press("Enter");
    await expect(chapters.nth(i)).toHaveAttribute("aria-current", "step");
    await expect(stage.locator(".memory-still")).toHaveAttribute("src", "/lp/memory/" + (i + 1) + ".webp");
  }
  await expect(stage.locator(".memory-board")).toBeVisible();
  await stage.locator(".memory-skip").click();
  await expect(page.locator("#how")).toBeInViewport();
});

test("keeps the full music teacher illustration in the cover and on the page", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 480, height: 800 });
  await openLp(page);
  const section = page.locator(SECTION);
  await section.locator("summary").click();
  await section.getByRole("button", { name: /3年B組/ }).click();
  const slider = section.getByRole("slider");
  for (const volume of [3, 2]) {
    await slider.press("ArrowLeft");
    await expect(slider).toHaveAttribute("aria-valuenow", String(volume));
  }
  await expect(section.getByTestId("shelf-archive-caption")).toContainText("中学校の音楽教師");
  await section.getByTestId("shelf-archive-open").click();
  await section.getByTestId("shelf-archive-read").click();
  const reader = section.getByTestId("shelf-inline-reader");
  const checkPlate = async (selector: string) => {
    const image = reader.locator(selector);
    await expect(image).toHaveAttribute("src", /classB-music-teacher.webp/);
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => {
      const frame = img.parentElement!.getBoundingClientRect();
      const box = img.getBoundingClientRect();
      return img.naturalWidth > img.naturalHeight && getComputedStyle(img).objectFit === "contain" &&
        box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1 &&
        box.left >= frame.left - 1 && box.right <= frame.right + 1;
    })).toBe(true);
  };
  await checkPlate(".archive-cover__art");
  await reader.locator(".book-viewer__turn").last().click();
  await checkPlate(".mobile-book-page__art .page-photo__image");
  await page.setViewportSize({ width: 375, height: 715 });
  await checkPlate(".mobile-book-page__art .page-photo__image");
  await page.setViewportSize({ width: 1366, height: 860 });
  await checkPlate(".picture-book-sheet--image .page-photo__image");
});

test("fits landscape plates in the sample spread, style preview and shelf without inner scrollbars", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 548, height: 844 });
  await openLp(page);
  const stage = page.locator("#share .book-stage");
  await stage.locator(".next").click();
  await expect(stage.getByText(/東京へ発つ朝/)).toBeVisible();
  const station = stage.locator('.sample-plate img[src$="/2.webp"]');
  await expect(station).toBeVisible();
  for (const width of [320, 548, 600, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => stage.locator(".sample-plate").evaluateAll(plates =>
      plates.length === 5 && plates.every(plate => {
        const css = getComputedStyle(plate);
        const img = plate.querySelector("img");
        return css.overflowX === "visible" && css.overflowY === "visible" &&
          img && img.clientWidth > img.clientHeight && img.naturalWidth > 0;
      })
    )).toBe(true);
  }
  const styles = page.locator("section").filter({has: page.locator(".omoide-style-tiles")}).last();
  const checkLandscape = async (img: import("@playwright/test").Locator) => {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) =>
      el.complete && el.currentSrc === el.src &&
      el.naturalWidth > el.naturalHeight && el.clientWidth > el.clientHeight &&
      getComputedStyle(el).objectFit === "contain"
    )).toBe(true);
  };
  const buttons = styles.getByRole("button");
  const preview = styles.locator(".shelf-binding__art");
  await expect(buttons).toHaveCount(12);
  for (const button of await buttons.all()) {
    await button.click();
    await expect(preview).toHaveAttribute("alt", await button.innerText());
    await checkLandscape(preview);
  }
  await checkLandscape(page.locator(HERO).getByTestId("shelf-archive-tape-3").locator(".shelf-binding__art"));
});
