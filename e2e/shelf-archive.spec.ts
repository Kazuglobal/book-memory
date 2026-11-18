import { test, expect, type Page } from "@playwright/test";

// 曲面の本棚（/shelf/[shareUuid]）のスモーク。本番のページは Prisma と所有者クッキーに
// ぶら下がるので、DB 非依存の QA ハーネス /qa/shelf-archive（9 冊・ページは固定データ）で
// 「棚を送る → 表紙から詳細を開く → その場で読む → 閉じる」と、スマホ幅の崩れを通す。
// 冊数・題名は src/app/qa/shelf-archive/QaShelfArchive.tsx と一致させること。

const MIDDLE_TITLE = "雪の日の帰り道、ふたりで歌った校歌のこと"; // No.05（9 冊のまん中）
const NEXT_TITLE = "夏休みの自由研究"; // No.06

test.use({
  // Playwright の chromium は既定が en-US。日本語のラベルを探すので固定する。
  locale: "ja-JP",
});

async function openShelf(page: Page) {
  await page.goto("/qa/shelf-archive");
  // 最初の配置を書き込むまで棚は visibility:hidden。ここが出たらハイドレーション済み。
  await expect(page.locator("[data-ready='true']")).toHaveCount(1, { timeout: 30_000 });
}

function slider(page: Page) {
  return page.getByRole("slider", { name: "巻数の目盛り" });
}

test.describe("curved shelf archive", () => {
  test("browses the shelf, opens a book from its cover and reads it in place", async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 1366, height: 768 });
    await openShelf(page);

    const caption = page.getByTestId("shelf-archive-caption");
    await expect(caption.getByText(MIDDLE_TITLE)).toBeVisible();
    await expect(slider(page)).toHaveAttribute("aria-valuenow", "5");

    // 矢印で1冊送る。キャプションと目盛りがついてくる。
    await page.getByTestId("shelf-archive-next").click();
    await expect(slider(page)).toHaveAttribute("aria-valuenow", "6");
    await expect(caption.getByText(NEXT_TITLE)).toBeVisible();
    await expect(page.getByTestId("shelf-archive-announce")).toHaveText(`${NEXT_TITLE} を選んでいます`);

    // 背表紙を押すと、その本まで棚が送られる（詳細は開かない）。
    await page.getByTestId("shelf-archive-tape-7").locator("[data-face='spine']").click();
    await expect(slider(page)).toHaveAttribute("aria-valuenow", "8");
    await expect(page.getByTestId("shelf-archive-sheet")).not.toHaveAttribute("open", "");

    // 正面を向いた表紙そのものの中央を押して詳細を開く。locator.click は、押した点に
    // あるのが表紙（かその子）であることまで確かめるので、3D の面が当たり判定から
    // 外れる（棚の要素が押されたことになる）と、ここで落ちる。
    const sheet = page.getByTestId("shelf-archive-sheet");
    await page.getByTestId("shelf-archive-tape-7").locator("[data-face='cover']").click();
    await expect(sheet).toHaveAttribute("open", "");
    await expect(sheet.getByRole("heading", { name: "祖父の船" })).toBeVisible();
    await page.getByTestId("shelf-archive-sheet-close").click();
    await expect(sheet).not.toHaveAttribute("open", "", { timeout: 5_000 });

    // 表紙の左下のボタンでも開く。紙は表紙の位置から広がる。
    await page.getByTestId("shelf-archive-open").click();
    await expect(sheet).toHaveAttribute("open", "");
    await expect(sheet.getByRole("heading", { name: "祖父の船" })).toBeVisible();
    await expect(page.getByTestId("shelf-archive-excerpt")).toContainText("あの日のことを");
    await expect(page.getByTestId("shelf-archive-poster")).toBeVisible();

    // その場で読む（ページを離れない）。
    await page.getByTestId("shelf-archive-read").click();
    await expect(page.getByTestId("shelf-inline-reader")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/qa/shelf-archive");

    // Esc で閉じると、紙が表紙へ畳まれて棚に戻り、開いたボタンへフォーカスが戻る。
    await page.keyboard.press("Escape");
    await expect(sheet).not.toHaveAttribute("open", "", { timeout: 5_000 });
    await expect(page.getByTestId("shelf-archive-open")).toBeFocused();
  });

  test("keeps the shelf inside the viewport and every book reachable on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openShelf(page);

    // 100vw の棚が縦スクロールバーの幅だけはみ出して、横スクロールが出ない。
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);

    // 棚の中身は、フォーカス移動や scrollIntoView でスクロールされない（overflow: clip）。
    const shifted = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>("[data-testid='shelf-archive']");
      document.querySelector("[data-testid='shelf-archive-tape-8'] [data-face='spine']")?.scrollIntoView();
      return root ? root.scrollLeft + root.scrollTop : -1;
    });
    expect(shifted).toBe(0);

    // 本はスクリーンリーダー向けの素のリンクとしても必ず並ぶ。
    const nav = page.getByRole("navigation", { name: "この棚の絵本一覧" });
    await expect(nav.getByRole("link", { name: /祖父の船/ })).toHaveAttribute(
      "href",
      "/share/22222222-3333-4444-8555-777777777777"
    );
  });

  test("opens the details by tapping the cover itself on a touch phone", async ({ browser }) => {
    const context = await browser.newContext({
      locale: "ja-JP",
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    try {
      await openShelf(page);
      await page.getByTestId("shelf-archive-tape-4").locator("[data-face='cover']").tap();
      const sheet = page.getByTestId("shelf-archive-sheet");
      await expect(sheet).toHaveAttribute("open", "");
      await expect(sheet.getByRole("heading", { name: MIDDLE_TITLE })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("keeps the top of the details readable on a short screen", async ({ page }) => {
    // 1024×400 で長い題名の本を開くと、中央揃えの文字が上へはみ出して巻数・作者が
    // 隠れ、scrollTop: 0 でも戻せなかった。冒頭から読めて、最後まで下へ送れること。
    await page.setViewportSize({ width: 1024, height: 400 });
    await openShelf(page);
    await page.getByTestId("shelf-archive-open").click();

    const sheet = page.getByTestId("shelf-archive-sheet");
    await expect(sheet.getByRole("heading", { name: MIDDLE_TITLE })).toBeVisible();
    await page.waitForTimeout(1_800); // 紙が広がり、文字がせり上がり終わるまで

    const layout = await sheet.evaluate((dialog) => {
      dialog.scrollTop = 0;
      const top = (selector: string) => dialog.querySelector(selector)?.getBoundingClientRect().top ?? -1;
      return {
        subtitleTop: top("[data-rise]"),
        titleTop: top("h2"),
        scrollable: dialog.scrollHeight > dialog.clientHeight,
      };
    });
    expect(layout.subtitleTop).toBeGreaterThanOrEqual(0);
    expect(layout.titleTop).toBeGreaterThan(layout.subtitleTop);
    expect(layout.scrollable).toBe(true);

    // いちばん下の「よむ」ボタンまで送れる。
    const read = page.getByTestId("shelf-archive-read");
    await read.scrollIntoViewIfNeeded();
    await expect(read).toBeInViewport();
  });
});
