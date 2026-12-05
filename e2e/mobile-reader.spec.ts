import { test, expect, type CDPSession, type Page } from "@playwright/test";

// スマホで絵本が読めること。2026-11-14 に実機（iPhone・幅 375px）で
// 「本が画面の 4 割の幅に縮む」「本文が数 px」「ボタンが 1 文字ずつ縦に折れる」が
// 見つかった。原因は 2 つ:
//  - 共有ページが本の幅を画面の高さから逆算していた（(100dvh - 300px) * 0.714）
//  - 本棚の「よむ」が、狭い画面でも 3D の見開き 2 ページを幅に押し込んでいた
// どちらも見た目の数値で固定する（文言やクラス名ではなく、箱の大きさを測る）。
//
// 2026-11-19: 「本文の長いページでは、つぎ を押すのに毎回下へスクロールが要る」と
// 指摘された。リーダーは 1 画面に収め（本文が長ければ本文の枠の中だけがスクロールする）、
// 「まえ／つぎ」とページ番号は最初から画面の中にある。横のスワイプでもめくれる。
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

/** 本文の 1 ページ表示が読める大きさで、本文は最後まで読めること。 */
async function expectReadablePage(page: Page, viewportWidth: number, minFrameWidth: number) {
  const frame = page.locator(".mobile-book-page-frame").first();
  await expect(frame).toBeVisible();
  const frameBox = (await frame.boundingBox())!;
  expect(frameBox.width).toBeGreaterThanOrEqual(minFrameWidth);
  expect(frameBox.width).toBeLessThanOrEqual(viewportWidth);

  const text = page.locator(".mobile-book-page__caption p").first();
  const metrics = await text.evaluate((node) => {
    const caption = node.closest(".mobile-book-page__caption") as HTMLElement;
    // 長い本文は枠の中でスクロールする。いちばん下まで送れば最後の行まで見える。
    caption.scrollTop = caption.scrollHeight;
    const end = caption.scrollHeight - caption.clientHeight - caption.scrollTop;
    const textBottom = node.getBoundingClientRect().bottom;
    const captionBottom = caption.getBoundingClientRect().bottom;
    caption.scrollTop = 0;
    return {
      fontSize: parseFloat(getComputedStyle(node).fontSize),
      end,
      lastLineInside: textBottom <= captionBottom + 1,
      // 本文の枠が潰れていない（数行は読める高さがある）。
      captionHeight: caption.clientHeight,
    };
  });
  expect(metrics.fontSize).toBeGreaterThanOrEqual(16);
  expect(metrics.end).toBeLessThanOrEqual(1);
  expect(metrics.lastLineInside).toBe(true);
  expect(metrics.captionHeight).toBeGreaterThanOrEqual(90);
}

/** リーダー（文字サイズ・ページ・まえ／つぎ）が 1 画面の中、bottomLimit より上に収まる。 */
async function expectReaderOnOneScreen(page: Page, bottomLimit: number) {
  const viewer = (await page.locator(".book-viewer").first().boundingBox())!;
  const nav = (await page.locator(".book-viewer__nav").first().boundingBox())!;
  expect(viewer.y).toBeGreaterThanOrEqual(0);
  expect(nav.y + nav.height).toBeLessThanOrEqual(bottomLimit + 1);
  const next = (await page.getByRole("button", { name: "つぎ" }).boundingBox())!;
  expect(next.y + next.height).toBeLessThanOrEqual(bottomLimit + 1);
  expect(next.height).toBeLessThanOrEqual(52);
}

/**
 * 本物の指の操作（CDP のタッチ）。touch-action まで含めてブラウザに処理させる。
 * 指は止めてから離す: 速さを残したまま離すと Chrome は慣性の動きを始め、次の 1 回の
 * タップはそれを止めるのに使われてクリックにならない（ブラウザの標準の動き）。
 */
async function touchSwipe(cdp: CDPSession, from: [number, number], to: [number, number], steps = 12) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from[0], y: from[1] }] });
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: from[0] + ((to[0] - from[0]) * i) / steps,
          y: from[1] + ((to[1] - from[1]) * i) / steps,
        },
      ],
    });
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: to[0], y: to[1] }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

function pageNumber(page: Page) {
  return page.locator(".book-viewer__page").first();
}

test.use({ locale: "ja-JP", hasTouch: true });

for (const phone of PHONES) {
  test.describe(`phone ${phone.name}`, () => {
    test.use({ viewport: { width: phone.width, height: phone.height } });

    test("the shared book fills the screen width and its text is readable", async ({ page }) => {
      test.slow();
      await mockShare(page);
      await page.goto(`/share/${SHARE_UUID}`);

      // 表紙。表紙は絵なので、背の低い画面では「つぎ」を 1 画面に残すために縮めてよい。
      // ただし無駄には縮めない: 画面幅の半分以上を使うか、残りの高さいっぱいに立つ
      // （以前は高さから逆算した幅で 155px ＝ 4 割まで縮んでいた）。
      const cover = page.locator(".picture-book-cover").first();
      await expect(cover).toBeVisible({ timeout: 30_000 });
      const coverBox = (await cover.boundingBox())!;
      const stageBox = (await page.locator(".book-viewer__stage").first().boundingBox())!;
      expect(coverBox.width).toBeGreaterThanOrEqual(150);
      expect(
        coverBox.width >= phone.width * 0.55 || coverBox.height >= stageBox.height - 2
      ).toBe(true);
      const barTop = (await page.locator(".share-engagement-actions").boundingBox())!.y;
      await expectReaderOnOneScreen(page, barTop);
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

      // 本文の長いページでも、ページ番号と前後ボタンはスクロールせずに見える
      // （下に固定したいいねのバーより上）。
      await expect(page.getByText("1 / 4", { exact: true })).toBeInViewport();
      const labelBox = (await page.getByText("1 / 4", { exact: true }).boundingBox())!;
      expect(labelBox.height).toBeLessThanOrEqual(40);
      await expectReaderOnOneScreen(page, barTop);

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

    test("a sideways swipe turns the page and a vertical one scrolls the text", async ({ page, context }) => {
      test.slow();
      await mockShare(page);
      await page.goto(`/share/${SHARE_UUID}`);
      await expect(page.locator(".picture-book-cover").first()).toBeVisible({ timeout: 30_000 });
      // The phone layout switches on right after mount; swipes are followed from then on.
      await expect(page.locator(".book-viewer[data-layout='phone']")).toHaveCount(1);
      const cdp = await context.newCDPSession(page);
      const stage = (await page.locator(".book-viewer__stage").first().boundingBox())!;
      const midY = stage.y + stage.height / 2;

      // 右から左へ: 表紙 → 1 ページ目 → 2 ページ目。
      await touchSwipe(cdp, [phone.width - 30, midY], [30, midY + 4]);
      await expect(pageNumber(page)).toHaveText("1 / 4");
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);
      await touchSwipe(cdp, [phone.width - 30, midY], [30, midY]);
      await expect(pageNumber(page)).toHaveText("2 / 4");
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);

      // 本文の上で縦に送る: 本文がスクロールし、ページはめくれず、別の本へも移らない。
      const caption = page.locator(".mobile-book-page__caption").first();
      const captionBox = (await caption.boundingBox())!;
      const scrollable = await caption.evaluate((node) => node.scrollHeight > node.clientHeight + 1);
      await touchSwipe(
        cdp,
        [phone.width / 2, captionBox.y + captionBox.height - 10],
        [phone.width / 2 + 4, captionBox.y + 10]
      );
      await page.waitForTimeout(500);
      await expect(pageNumber(page)).toHaveText("2 / 4");
      expect(new URL(page.url()).pathname).toBe(`/share/${SHARE_UUID}`);
      if (scrollable) {
        expect(await caption.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
      }

      // 左から右へ: 1 ページもどる。
      await touchSwipe(cdp, [30, midY], [phone.width - 30, midY]);
      await expect(pageNumber(page)).toHaveText("1 / 4");
    });

    // 2026-11-19: 「いいねやコメントをするときの UI が見切れる」。入力欄が 14px だと iOS が
    // 画面を拡大し、紙の下のフォームはキーボードの下に隠れていた。キーボードは、見えている
    // 範囲（visualViewport）を縮めて再現する。
    test("the comment sheet keeps its fields and the send button above the keyboard", async ({ page }) => {
      test.slow();
      await page.addInitScript(() => {
        const fake = Object.assign(new EventTarget(), {
          height: window.innerHeight,
          width: window.innerWidth,
          offsetTop: 0,
          offsetLeft: 0,
          pageTop: 0,
          pageLeft: 0,
          scale: 1,
        });
        Object.defineProperty(window, "visualViewport", { configurable: true, value: fake });
      });
      await mockShare(page);
      await page.goto(`/share/${SHARE_UUID}`);
      await expect(page.locator(".picture-book-cover").first()).toBeVisible({ timeout: 30_000 });

      // 下のバーの 4 つのボタンは、文字が切れず画面の中にある。
      for (const label of ["いいね", "コメント", "共有", "通報"]) {
        const button = page.getByTitle(label, { exact: true });
        await expect(button).toBeInViewport({ ratio: 1 });
        expect(await button.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      }

      await expect(async () => {
        await page.getByTitle("コメント", { exact: true }).click({ timeout: 2_000 });
        await expect(page.locator(".share-comment-drawer--open")).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      const drawer = page.locator(".share-comment-drawer--open");
      const body = page.getByRole("textbox", { name: "コメント", exact: true });
      const send = page.getByRole("button", { name: "送信", exact: true });
      await shot(page, `comments-${phone.name}-open`);

      // 入力欄は 16px 以上（iOS が拡大しない）。紙は画面の幅ちょうどで、中身が横にはみ出さない。
      for (const field of [body, page.getByRole("textbox", { name: "名前", exact: true })]) {
        expect(await field.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
      }
      const box = (await drawer.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(phone.width);
      expect(await drawer.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      await expect(send).toBeInViewport({ ratio: 1 });

      // キーボードが出る: 見えている高さが 300px ほど減る。紙ごとキーボードの上へ上がり、
      // 入力欄と「送信」は見えている範囲の中に残る。
      const visible = phone.height - 300;
      await body.focus();
      await page.evaluate((height) => {
        const viewport = window.visualViewport as unknown as { height: number } & EventTarget;
        viewport.height = height;
        viewport.dispatchEvent(new Event("resize"));
      }, visible);
      await expect
        .poll(async () => {
          const rect = (await drawer.boundingBox())!;
          return rect.y + rect.height;
        })
        .toBeLessThanOrEqual(visible + 1);
      expect((await drawer.boundingBox())!.y).toBeGreaterThanOrEqual(0);
      await body.scrollIntoViewIfNeeded();
      for (const control of [body, send]) {
        const rect = (await control.boundingBox())!;
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.y + rect.height).toBeLessThanOrEqual(visible + 1);
      }
      await shot(page, `comments-${phone.name}-keyboard`);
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

    // 2026-12-05 の報告: 本棚から開いた本の共有ページに、本棚へ戻るボタンが無かった。
    // API は棚を持ち主と幹事にしか返さない（AR-001）ので、本棚のページから来た人には
    // 来た棚へ戻る短いリンクを出す。作者の名前の見出しは同じ行に残る。
    test("a visitor who came from the shelf gets the way back and still sees whose book it is", async ({
      page,
      baseURL,
    }) => {
      test.slow();
      const shelfPath = "/shelf/55555555-2222-4333-8444-555555555555";
      await mockShare(page, false);
      await page.goto(`/share/${SHARE_UUID}`, { referer: `${baseURL}${shelfPath}` });
      await expect(page.locator(".picture-book-cover").first()).toBeVisible({ timeout: 30_000 });

      const back = page.getByRole("link", { name: "本棚へもどる" });
      await expect(back).toBeVisible();
      await expect(back).toHaveAttribute("href", shelfPath);
      const backBox = (await back.boundingBox())!;
      expect(backBox.height).toBeLessThanOrEqual(40);
      expect(backBox.width).toBeGreaterThanOrEqual(44);

      const title = page.getByRole("heading", { name: /和史さんのおもいで/ });
      await expect(title).toBeVisible();
      const titleBox = (await title.boundingBox())!;
      expect(titleBox.width).toBeGreaterThan(80);
      expect(titleBox.height).toBeLessThanOrEqual(32);
      expect(titleBox.x).toBeGreaterThanOrEqual(backBox.x + backBox.width);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(phone.width);
      // 同じ行。
      expect(Math.abs(backBox.y + backBox.height / 2 - (titleBox.y + titleBox.height / 2))).toBeLessThan(4);
      await expectNoHorizontalScroll(page);
      await shot(page, `share-${phone.name}-from-shelf`);

      await back.click();
      await expect(page).toHaveURL(new RegExp(`${shelfPath}$`));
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
      // 棚の下で開くリーダーも、まえ／つぎ まで 1 画面に入る。
      await expectReaderOnOneScreen(page, phone.height);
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
