import { test, expect, type Page } from "@playwright/test";

// スマホで絵本が読めること。2026-11-14 に実機（iPhone・幅 375px）で
// 「本が画面の 4 割の幅に縮む」「本文が数 px」「ボタンが 1 文字ずつ縦に折れる」が
// 見つかった。原因は 2 つ:
//  - 共有ページが本の幅を画面の高さから逆算していた（(100dvh - 300px) * 0.714）
//  - 本棚の「よむ」が、狭い画面でも 3D の見開き 2 ページを幅に押し込んでいた
// どちらも見た目の数値で固定する（文言やクラス名ではなく、箱の大きさを測る）。
//
// DB は使わない: 共有ページは /api/share をモックし、本棚は QA ハーネス /qa/shelf-3d を使う。

const SHARE_UUID = "11111111-2222-4333-8444-555555555555";
const QA_SHARE_UUID = "22222222-3333-4444-8555-666666666666";
const SHELF_NAME = "青森県立かさ高等学校 昭和六十三年卒 三年B組 同窓会";
// 生成される本文は 200〜300 字（prompts.ts）。長い方で確かめる。
const LONG_TEXT =
  "季節は巡り、青森での暮らしは私の血肉となっていった。春の芽吹き、夏の湿り気、そして厳しい冬の静寂。" +
  "地元の人たちと混ざり合い、言葉の端々から土地の匂いを覚えていった。何もかもが初めてで、何もかもが懐かしい。" +
  "雪かきの朝、隣の家のおばあさんが差し出してくれた湯気の立つお茶の温かさを、いまでもはっきりと覚えている。" +
  "あの一杯が、知らない町を自分の町に変えてくれた。帰り道の雪は、行きよりも少しだけやわらかく見えた。";

const PAGES = [0, 1, 2, 3].map((pageIndex) => ({
  id: `page-${pageIndex}`,
  pageIndex,
  text: `${pageIndex + 1}ページ目。${LONG_TEXT}`,
  imagePath: "/style-previews/storybook.png",
  imageStatus: "completed",
}));

function sharePayload(uuid: string, withShelf = true) {
  return {
    success: true,
    data: {
      uuid,
      isPublic: true,
      expiresAt: "2099-01-01T00:00:00.000Z",
      book: {
        id: "mobile_reader_book",
        title: "北へ、わたしの旅路",
        authorName: "和史",
        illustrationStyle: "storybook",
        status: "completed",
        createdAt: "2026-05-02T00:00:00.000Z",
        pages: PAGES,
      },
      navigation: {
        previous: { uuid: "33333333-2222-4333-8444-555555555555", title: "海を越えた、あしたの種" },
        next: { uuid: "44444444-2222-4333-8444-555555555555", title: "はじめての遠足" },
        position: { current: 2, total: 3 },
      },
      // 本棚へのリンクは持ち主と幹事にしか返らない。ほかの人は null。
      shelf: withShelf
        ? { shareUuid: "55555555-2222-4333-8444-555555555555", name: SHELF_NAME }
        : null,
    },
  };
}

// いちばん狭い端末、iPhone SE（バーあり / なし）、いまの標準的な大きさ。
const PHONES = [
  { name: "320x640", width: 320, height: 640 },
  { name: "375x520", width: 375, height: 520 },
  { name: "375x667", width: 375, height: 667 },
  { name: "390x844", width: 390, height: 844 },
];

const SHOTS = process.env.E2E_SHOT_DIR;

async function shot(page: Page, name: string) {
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/${name}.png` });
  }
}

async function mockShare(page: Page, withShelf = true) {
  await page.route("**/api/share/*/engagement*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: { likeCount: 1, commentCount: 1, likedByVisitor: false, comments: [] },
      }),
    })
  );
  await page.route(/\/api\/share\/[0-9a-f-]+$/, (route) => {
    const uuid = new URL(route.request().url()).pathname.split("/").pop() ?? SHARE_UUID;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(sharePayload(uuid, withShelf)),
    });
  });
}

/** 横にはみ出して、ページ全体が横スクロールしていないこと。 */
async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

/** 本文の 1 ページ表示が読める大きさであること。 */
async function expectReadablePage(page: Page, viewportWidth: number, minFrameWidth: number) {
  const frame = page.locator(".mobile-book-page-frame").first();
  await expect(frame).toBeVisible();
  const frameBox = (await frame.boundingBox())!;
  expect(frameBox.width).toBeGreaterThanOrEqual(minFrameWidth);
  expect(frameBox.width).toBeLessThanOrEqual(viewportWidth);

  const text = page.locator(".mobile-book-page__caption p").first();
  const metrics = await text.evaluate((node) => {
    const caption = node.closest(".mobile-book-page__caption") as HTMLElement;
    return {
      fontSize: parseFloat(getComputedStyle(node).fontSize),
      // 本文が枠の中だけでスクロールしていない（全部見えている）。
      clipped: caption.scrollHeight - caption.clientHeight,
    };
  });
  expect(metrics.fontSize).toBeGreaterThanOrEqual(16);
  expect(metrics.clipped).toBeLessThanOrEqual(1);
}

test.use({ locale: "ja-JP", hasTouch: true });

for (const phone of PHONES) {
  test.describe(`phone ${phone.name}`, () => {
    test.use({ viewport: { width: phone.width, height: phone.height } });

    test("the shared book fills the screen width and its text is readable", async ({ page }) => {
      test.slow();
      await mockShare(page);
      await page.goto(`/share/${SHARE_UUID}`);

      // 表紙。本は画面幅をほぼ使う（高さから逆算して縮まない）。
      const cover = page.locator(".picture-book-cover").first();
      await expect(cover).toBeVisible({ timeout: 30_000 });
      // 表紙は絵なので、背の低い画面では「つぎ」を 1 画面目に残すために縮めてよい。
      // それでも画面幅の半分は使う（以前は 155px ＝ 4 割だった）。
      expect((await cover.boundingBox())!.width).toBeGreaterThanOrEqual(phone.width * 0.55);
      await shot(page, `share-${phone.name}-cover`);

      // 本棚へ戻るリンクは 1 行で、画面からはみ出さない。
      const shelfLink = page.getByRole("link", { name: /の本棚でみんなの本を見る/ });
      const linkBox = (await shelfLink.boundingBox())!;
      expect(linkBox.height).toBeLessThanOrEqual(40);
      expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(phone.width);

      // 文字サイズの行が 1 行（ラベルが 1 文字ずつ縦に折れていない）。
      const sizeLabel = page.getByText("文字サイズ", { exact: true });
      expect((await sizeLabel.boundingBox())!.height).toBeLessThanOrEqual(24);

      await page.getByRole("button", { name: "つぎ" }).click();
      await expect(page.locator(".mobile-book-page__caption p").first()).toContainText("1ページ目");
      // めくりのアニメーションが終わるのを待つ。
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);
      await expectReadablePage(page, phone.width, phone.width - 24 - 1);
      await expectNoHorizontalScroll(page);
      await shot(page, `share-${phone.name}-page`);

      // ページ番号と前後ボタンは、下に固定したバーに隠れない（スクロールすれば全部見える）。
      const pageLabel = page.getByText("1 / 4", { exact: true });
      await pageLabel.evaluate((node) => node.scrollIntoView({ block: "end" }));
      const labelBox = (await pageLabel.boundingBox())!;
      const barBox = (await page.locator(".share-engagement-actions").boundingBox())!;
      expect(labelBox.height).toBeLessThanOrEqual(40);
      expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(barBox.y + 1);

      // いちばん下から「つぎ」を押すと、次のページは先頭から見える
      // （絵と冒頭の数行が画面の上へ切れたままにならない）。
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.getByRole("button", { name: "つぎ" }).click();
      await expect(page.locator(".mobile-book-page__caption p").first()).toContainText("2ページ目");
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);
      await expect
        .poll(async () => (await page.locator(".mobile-book-page__art").first().boundingBox())!.y)
        .toBeGreaterThanOrEqual(60);
      await page.getByRole("button", { name: "まえ" }).click();
      await expect(page.locator(".mobile-book-page__caption p").first()).toContainText("1ページ目");
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);

      // ほかの本へは、文字つきのボタンで移る。いちばん下まで送れば、バーの上に出る。
      const nextBook = page.getByRole("button", { name: "次の絵本: はじめての遠足" });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(nextBook).toBeVisible();
      const nextBox = (await nextBook.boundingBox())!;
      const barAfterScroll = (await page.locator(".share-engagement-actions").boundingBox())!;
      expect(nextBox.y + nextBox.height).toBeLessThanOrEqual(barAfterScroll.y + 1);
      await shot(page, `share-${phone.name}-bottom`);

      // 文字サイズ「大」でもはみ出さない。
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole("button", { name: "大", exact: true }).click();
      await expectNoHorizontalScroll(page);
      const large = await page
        .locator(".mobile-book-page__caption p")
        .first()
        .evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
      expect(large).toBeGreaterThanOrEqual(19);
      await shot(page, `share-${phone.name}-large`);
    });

    test("a visitor without the shelf link still sees whose book it is", async ({ page }) => {
      test.slow();
      await mockShare(page, false);
      await page.goto(`/share/${SHARE_UUID}`);
      await expect(page.locator(".picture-book-cover").first()).toBeVisible({ timeout: 30_000 });

      // 作者の名前が出るのはこの見出しだけ。1 行で、画面の中に収まる。
      const title = page.getByRole("heading", { name: /和史さんのおもいで/ });
      await expect(title).toBeVisible();
      const box = (await title.boundingBox())!;
      expect(box.width).toBeGreaterThan(100);
      expect(box.height).toBeLessThanOrEqual(32);
      expect(box.x + box.width).toBeLessThanOrEqual(phone.width);
      await expectNoHorizontalScroll(page);
      await shot(page, `share-${phone.name}-no-shelf`);
    });

    test("scrolling the shared book does not flip to another book", async ({ page }) => {
      test.slow();
      await mockShare(page);
      await page.goto(`/share/${SHARE_UUID}`);
      await page.getByRole("button", { name: "つぎ" }).click();
      await expect(page.locator(".mobile-book-page__caption p").first()).toBeVisible();

      // 指で上へ大きく送る。ページがスクロールするだけで、別の本へは移らない。
      const shell = page.locator(".share-reader-shell");
      await shell.dispatchEvent("touchstart", {
        touches: [{ identifier: 0, clientX: 180, clientY: 420 }],
      });
      await shell.dispatchEvent("touchend", {
        changedTouches: [{ identifier: 0, clientX: 180, clientY: 120 }],
      });
      await page.waitForTimeout(500);
      expect(new URL(page.url()).pathname).toBe(`/share/${SHARE_UUID}`);
    });

    test("reading from the shelf opens a readable page, not the 3D spread", async ({ page }) => {
      test.slow();
      await mockShare(page);
      await page.goto("/qa/shelf-3d");

      const read = page.getByTestId("shelf3d-read");
      await expect(page.getByTestId("shelf3d-book-rail")).toBeVisible({ timeout: 30_000 });
      await shot(page, `shelf-${phone.name}-list`);
      // 「よむ」はハイドレーションが済むまで何も起きないので、開くまで押し直す。
      const reader = page.getByTestId("shelf-inline-reader");
      await expect(async () => {
        await read.click({ timeout: 2_000 });
        await expect(reader).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });

      // 狭い画面では WebGL の canvas を作らない。
      await expect(page.locator("canvas")).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe("/qa/shelf-3d");

      // 「棚にもどる」は 1 行。
      const close = page.getByTestId("shelf-inline-reader-close");
      expect((await close.boundingBox())!.height).toBeLessThanOrEqual(48);
      await shot(page, `shelf-${phone.name}-cover`);

      // 前後のボタンとページ番号が 1 行に収まる（1 文字ずつ縦に折れない）。
      const next = page.getByRole("button", { name: "つぎ" });
      expect((await next.boundingBox())!.height).toBeLessThanOrEqual(52);
      await expectNoHorizontalScroll(page);

      await next.click();
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);
      // 棚は画面の両端に余白と枠があるので、その分だけ狭い。
      await expectReadablePage(page, phone.width, phone.width - 70);
      await expectNoHorizontalScroll(page);
      await shot(page, `shelf-${phone.name}-page`);

      await close.click();
      await expect(reader).toHaveCount(0);
      await expect(read).toBeVisible();
    });
  });
}

// 英語のラベルは日本語より長い（Back to the shelf / Likes & comments / Text size）。
test.describe("English labels on a phone", () => {
  for (const size of [
    { width: 320, height: 640 },
    { width: 375, height: 667 },
  ]) {
    test.describe(`${size.width}px`, () => {
      test.use({ viewport: size, locale: "en-US" });

      test("the shelf reader and the shared book do not overflow", async ({ page }) => {
        test.slow();
        await mockShare(page);
        await page.goto("/qa/shelf-3d");
        const reader = page.getByTestId("shelf-inline-reader");
        await expect(async () => {
          await page.getByTestId("shelf3d-read").click({ timeout: 2_000 });
          await expect(reader).toBeVisible({ timeout: 3_000 });
        }).toPass({ timeout: 30_000 });

        // 上のボタン 2 つは、リーダーの枠から外へ出ない。
        const frame = (await reader.boundingBox())!;
        for (const control of [
          page.getByTestId("shelf-inline-reader-close"),
          reader.getByRole("link").first(),
          reader.getByRole("button", { name: "Next" }),
        ]) {
          const box = (await control.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(frame.x);
          expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
          expect(box.height).toBeLessThanOrEqual(52);
        }
        await expectNoHorizontalScroll(page);
        await shot(page, `shelf-${size.width}-en`);

        await page.goto(`/share/${SHARE_UUID}`);
        await expect(page.locator(".picture-book-cover").first()).toBeVisible({ timeout: 30_000 });
        expect(
          (await page.getByText("Text size", { exact: true }).boundingBox())!.height
        ).toBeLessThanOrEqual(24);
        await expectNoHorizontalScroll(page);
        await shot(page, `share-${size.width}-en`);
      });
    });
  }
});

test.describe("desktop is unchanged", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false });

  test("the shared book stays locked to one screen", async ({ page }) => {
    test.slow();
    await mockShare(page);
    await page.goto(`/share/${QA_SHARE_UUID}`);
    await expect(page.locator(".picture-book-cover").first()).toBeVisible({ timeout: 30_000 });
    const scrollable = await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight
    );
    expect(scrollable).toBeLessThanOrEqual(1);
    await shot(page, "share-1280x800-cover");
  });
});
