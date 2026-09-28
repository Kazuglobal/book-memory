import { test, expect, type Page } from "@playwright/test";

// LP 3D shelf queue 2026-09-28, #8: the landing page swaps its CSS bookshelves
// for the real 3D shelf (same component as /shelf) on WebGL-capable browsers.
// No database and no API: the sample books and their pages are static.

test.use({
  locale: "ja-JP",
  // headless chromium needs SwiftShader to expose WebGL (same as shelf-3d.spec).
  launchOptions: { args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] },
  actionTimeout: 30_000,
});
test.describe.configure({ timeout: 180_000 });
const slowExpect = expect.configure({ timeout: 60_000 });

const HERO = ".omoide-hero-shelf3d";
const SECTION = "#shelf";

async function openLp(page: Page) {
  const shareRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/share/")) shareRequests.push(request.url());
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  return shareRequests;
}

async function waitFor3d(page: Page, scope: string) {
  await page.locator(scope).first().scrollIntoViewIfNeeded();
  await slowExpect(page.locator(`${scope} [data-shelf3d-state="3d"]`)).toBeAttached();
  await slowExpect(page.locator(`${scope} canvas`)).toBeVisible();
}

test("the hero shows the 3D shelf, advances on its own, and reads a sample book without the API", async ({
  page,
}) => {
  const shareRequests = await openLp(page);
  await waitFor3d(page, HERO);

  // The HUD title card names the presented book (auto steps are not announced).
  const title = page.locator(`${HERO} [data-testid="shelf3d-stage"] h2`);
  await slowExpect(title).toContainText("看護師になった私");
  // Auto-advance (5.5s) moves to the next sample book, and can be stopped.
  await slowExpect(title).toContainText("三代目のラーメン屋", { timeout: 15_000 });
  await page.locator(`${HERO} [data-testid="shelf3d-stop-autoplay"]`).click();
  await expect(page.locator(`${HERO} [data-testid="shelf3d-stop-autoplay"]`)).toHaveCount(0);

  await page.locator(`${HERO} [data-testid="shelf3d-read"]`).click();
  const spread = page.locator(`${HERO} [data-testid="shelf3d-spread"]`);
  await slowExpect(spread).toContainText("1 /");
  await page.locator(HERO).getByRole("button", { name: "つぎのページ" }).click();
  await slowExpect(spread).toContainText("2 /");

  await page.locator(HERO).getByRole("button", { name: "棚にもどる" }).click();
  await slowExpect(page.locator(`${HERO} [data-testid="shelf3d-read"]`)).toBeVisible();

  // Demo shelf: no share links, no API calls.
  await expect(page.locator(`${HERO} a[href^="/share/"]`)).toHaveCount(0);
  expect(shareRequests).toEqual([]);
});

test("the shared-shelf section switches classes on the 3D shelf", async ({ page }) => {
  await openLp(page);
  await waitFor3d(page, SECTION);

  const announce = page.locator(`${SECTION} [data-testid="shelf3d-announce"]`);
  await slowExpect(announce).toContainText("タクシー運転手の夜");

  await page.locator(SECTION).getByRole("button", { name: /3年A組/ }).click();
  await slowExpect(announce).toContainText("農家を継いで");
  await expect(page.locator(SECTION).getByRole("button", { name: /3年A組/ })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
});

test("without WebGL the LP keeps its CSS bookshelves", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (/webgl/.test(type)) return null;
      return (original as (...args: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await openLp(page);
  await page.locator(SECTION).scrollIntoViewIfNeeded();
  await page.waitForTimeout(3000);

  await expect(page.locator(`${HERO} [data-shelf3d-state="css"]`)).toBeAttached();
  await expect(page.locator(`${HERO} .omoide-bookshelf-wrap`)).toBeVisible();
  await expect(page.locator(`${SECTION} [data-shelf3d-state="css"]`)).toBeAttached();
  await expect(page.locator(SECTION).getByText("3年A組").first()).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
});
