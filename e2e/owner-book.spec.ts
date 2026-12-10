import { test, expect, type CDPSession, type Locator, type Page } from "@playwright/test";
import {
  executeLocalD1,
  isLocalApp,
  isLocalD1Available,
  seedShelfWithBook,
  sqlText,
  testCuid,
  type SeededShelfBook,
} from "./support/localD1";

// 持ち主の絵本ページ（/book/[bookId]）は、本棚（/shelf）と同じ開き方をする（2026-11-19）:
// 表紙の場面 → 表紙（か ▶）を押すと詳細の紙が広がる → 「よむ」でその紙の上で読む。
// スマホのリーダーは 1 画面に収まり、横のスワイプでめくれる。
//
// 本番のページは Prisma と所有者クッキーにぶら下がるので、DB 非依存の QA ハーネス
// /qa/owner-book（5 ページ・長い本文と短い本文）で通す。題名などは
// src/app/qa/owner-book/page.tsx と一致させること。

const TITLE = "マウンドを降りて、見つけた景色";
const SHOTS = process.env.E2E_SHOT_DIR;

async function shot(page: Page, name: string) {
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/${name}.png` });
  }
}

/**
 * 本物の指の操作（CDP のタッチ）。touch-action まで含めてブラウザに処理させる。
 * 指は止めてから離す: 速さを残したまま離すと Chrome は慣性の動きを始め、次の 1 回の
 * タップはそれを止めるのに使われてクリックにならない（ページの縦スクロールの後でも
 * 同じ。ブラウザの標準の動き）。
 */
async function touchSwipe(
  cdp: CDPSession,
  from: [number, number],
  to: [number, number],
  steps = 12,
  stepMs = 16
) {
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
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: to[0], y: to[1] }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

async function openHero(page: Page, query = "") {
  await page.goto(`/qa/owner-book${query}`);
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible({ timeout: 30_000 });
}

/**
 * シートの「よむ」を押す。紙が広がる間（clip-path、約 1 秒）は押した点が紙の外になり
 * Playwright が待つので、押す前に広がり終わるのを待つ。
 */
async function startReading(page: Page, press: "click" | "tap") {
  const read = page.getByTestId("shelf-archive-read");
  await expect(read).toBeEnabled({ timeout: 10_000 });
  await page.waitForTimeout(1_200);
  await read[press]();
  const reader = page.getByTestId("shelf-inline-reader");
  await expect(reader).toBeVisible();
  return reader;
}

const PHONES = [
  { name: "390x844", width: 390, height: 844 },
  { name: "320x640", width: 320, height: 640 },
];

for (const phone of PHONES) {
  test.describe(`phone ${phone.name}`, () => {
    test.use({
      locale: "ja-JP",
      viewport: { width: phone.width, height: phone.height },
      hasTouch: true,
      isMobile: true,
    });

    test("opens the book from its cover like the shelf, reads it on one screen and swipes the pages", async ({
      page,
      context,
    }) => {
      test.slow();
      await openHero(page);

      // 表紙の場面: 本棚と同じ札と題箋。題名と ▶ は最初の画面の中にある。
      const cover = page.getByTestId("owner-book-cover");
      await expect(cover.locator(".archive-cover__badge")).toHaveText("No.02");
      await expect(page.getByTestId("owner-book-open")).toBeInViewport();
      await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeInViewport();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
      await shot(page, `owner-${phone.name}-hero`);

      // 表紙そのものを指で押す（押した点が表紙であることまで確かめる）。
      await cover.tap();
      const sheet = page.getByTestId("shelf-archive-sheet");
      await expect(sheet).toHaveAttribute("open", "");
      await expect(sheet.getByRole("heading", { level: 2, name: TITLE })).toBeVisible();
      await expect(page.getByTestId("shelf-archive-excerpt")).toContainText("1ページ目。あの頃");
      await shot(page, `owner-${phone.name}-sheet`);

      await startReading(page, "tap");
      // シートは 1 画面のまま（縦にも横にもスクロールしない）。まえ／つぎ が画面の中。
      const sheetScroll = await sheet.evaluate((dialog) => ({
        y: dialog.scrollHeight - dialog.clientHeight,
        x: dialog.scrollWidth - dialog.clientWidth,
      }));
      expect(sheetScroll.y).toBeLessThanOrEqual(1);
      expect(sheetScroll.x).toBeLessThanOrEqual(1);
      await expect(page.getByRole("button", { name: "つぎ" })).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("shelf-archive-sheet-close")).toBeInViewport();
      await expect(page.getByText("← スワイプでめくれます →")).toBeVisible();
      await shot(page, `owner-${phone.name}-reader-cover`);

      // 横のスワイプで表紙をめくる（スマホの作りに切り替わってから）。
      await expect(page.locator(".book-viewer[data-layout='phone']")).toHaveCount(1);
      const cdp = await context.newCDPSession(page);
      const stage = (await page.locator(".book-viewer__stage").boundingBox())!;
      const midY = stage.y + stage.height / 2;
      await touchSwipe(cdp, [phone.width - 30, midY], [30, midY]);
      await expect(page.locator(".book-viewer__page")).toHaveText("1 / 5");
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);

      // 本文の長いページ: 本文は枠の中で最後まで送れて、つぎ は動かない。
      const caption = page.locator(".mobile-book-page__caption");
      const nextBefore = (await page.getByRole("button", { name: "つぎ" }).boundingBox())!;
      const fontSize = await caption.locator("p").evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
      expect(fontSize).toBeGreaterThanOrEqual(16);
      await caption.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      expect(await caption.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThanOrEqual(1);
      const nextAfter = (await page.getByRole("button", { name: "つぎ" }).boundingBox())!;
      expect(nextAfter.y).toBeCloseTo(nextBefore.y, 0);
      await shot(page, `owner-${phone.name}-reader-page`);

      // 少しだけ、ゆっくり横に動かして離すと、めくらずに戻る（速いフリックはめくる）。
      // 読んでいた本文の位置はそのまま。
      await caption.evaluate((node) => {
        node.scrollTop = 60;
      });
      const before = await caption.evaluate((node) => node.scrollTop);
      await touchSwipe(cdp, [phone.width - 40, midY], [phone.width - 90, midY], 10, 60);
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);
      await expect(page.locator(".book-viewer__page")).toHaveText("1 / 5");
      expect(Math.abs((await caption.evaluate((node) => node.scrollTop)) - before)).toBeLessThanOrEqual(2);

      // ボタンでもめくれる。次のページの本文は先頭から始まる。
      await page.getByRole("button", { name: "つぎ" }).tap();
      await expect(page.locator(".book-viewer__page")).toHaveText("2 / 5");
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);
      expect(await caption.evaluate((node) => node.scrollTop)).toBe(0);

      // 文字サイズ「大」でも 1 画面のまま。
      await page.getByRole("button", { name: "大", exact: true }).tap();
      expect(await caption.locator("p").evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(19);
      await expect(page.getByRole("button", { name: "つぎ" })).toBeInViewport({ ratio: 1 });
      await shot(page, `owner-${phone.name}-reader-large`);

      // 閉じると紙が表紙へ畳まれ、▶ にフォーカスが戻る。
      await page.getByTestId("shelf-archive-sheet-close").tap();
      await expect(sheet).not.toHaveAttribute("open", "", { timeout: 5_000 });
      await expect(page.getByTestId("owner-book-open")).toBeFocused();
    });
  });
}

// スマホでも本文を直せる（以前は見開き＝パソコンにしか「編集」が無かった）。
test.describe("editing on a phone", () => {
  test.use({ locale: "ja-JP", viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test("the owner edits the page text inside the one-screen reader", async ({ page }) => {
    test.slow();
    await openHero(page, "?edit=1");
    await page.getByTestId("owner-book-open").tap();
    await startReading(page, "tap");
    await page.getByRole("button", { name: "つぎ" }).tap();
    await expect(page.locator(".book-viewer__page")).toHaveText("1 / 5");
    await expect(page.locator(".page-turn-overlay")).toHaveCount(0);

    await page.getByRole("button", { name: "1ページ目の本文を編集できます" }).tap();
    const field = page.getByRole("textbox", { name: "1ページ目の本文を編集できます" });
    await expect(field).toBeVisible();
    // 16px 以上（iOS が拡大しない）。入力欄・保存・取消は画面の中にあり、指で押せる大きさ。
    expect(await field.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
    expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(120);
    for (const name of ["保存", "キャンセル"]) {
      const button = page.getByRole("button", { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // 編集中はめくれない。
    await expect(page.getByRole("button", { name: "つぎ" })).toBeDisabled();
    await shot(page, "owner-375-editing");

    await field.fill("スマホで書きかえた本文");
    await page.getByRole("button", { name: "キャンセル", exact: true }).tap();
    await expect(field).toHaveCount(0);
    await expect(page.locator(".mobile-book-page__caption")).toContainText("1ページ目。あの頃");
  });
});

// 2026-12-05 の要望: タイトルと本文を「どこで、どうやって」直せるか分かるように。
// 直せるのはリーダーの中だけ（表紙の「タイトルを編集」・各ページの「本文を編集」）なので、
// 最初の画面でそう言い、そこから直接リーダーを開く。
for (const phone of PHONES) {
  test.describe(`finding where to edit on a ${phone.name} phone`, () => {
    test.use({
      locale: "ja-JP",
      viewport: { width: phone.width, height: phone.height },
      hasTouch: true,
      isMobile: true,
    });

    test("the first screen names the edit buttons and opens the reader straight to them", async ({ page }) => {
      test.slow();
      await openHero(page, "?edit=1");

      // スクロールせずに、最初の画面にボタンがまるごと入っている（表紙を縮めて場所を空ける）。
      const edit = page.getByRole("button", { name: "絵本を編集" });
      await expect(edit).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const note = page.getByText("タイトル・本文・プロフィールを編集できます。表紙や本文のイラストは、自分の写真に差し替えられます。");
      await expect(note).toBeVisible();
      // 説明は、背の低い 320x640 では下端にかかってよい（ボタンが先）。
      if (phone.height >= 800) {
        await expect(note).toBeInViewport({ ratio: 1 });
      }
      const box = (await edit.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(phone.width);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
      await shot(page, `owner-${phone.name}-edit-guide`);

      // 詳細を飛ばしてリーダーが開き、表紙に「タイトルを編集」が見えている。
      await edit.tap();
      await expect(page.getByTestId("shelf-inline-reader")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("shelf-archive-read")).toHaveCount(0);
      const titleEdit = page.getByRole("button", { name: "タイトルを編集できます" });
      await expect(titleEdit).toHaveText("タイトルを編集");
      await page.waitForTimeout(1_200);
      await expect(titleEdit).toBeInViewport({ ratio: 1 });
      // 表紙の題箋の中に収まっている（ブランド名と並んでも切れない）。
      const label = (await page.locator(".book-viewer .archive-cover__label").boundingBox())!;
      const titleEditBox = (await titleEdit.boundingBox())!;
      expect(titleEditBox.x + titleEditBox.width).toBeLessThanOrEqual(label.x + label.width + 1);
      await shot(page, `owner-${phone.name}-edit-cover`);

      // 1ページ目には「本文を編集」。
      await page.getByRole("button", { name: "つぎ" }).tap();
      await expect(page.locator(".page-turn-overlay")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "1ページ目の本文を編集できます" })).toHaveText("本文を編集");
      await shot(page, `owner-${phone.name}-edit-page`);
    });
  });
}

// 持ち主が、表紙を自分の写真に替える。写真はブラウザで PNG に描き直してから送る。
// サーバー（所有者の確認・PNG の検査・審査）は単体テストで確かめている。ここは実ブラウザでの
// 変換と画面の流れ: QA ページには保存先が無いので、送信だけを差し替えて中身を調べる。
test.describe("replacing the cover with your own photo", () => {
  test.use({ locale: "ja-JP", viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test("converts the chosen photo to a PNG, sends it, and shows the new cover", async ({ page }) => {
    test.slow();
    let sent: { contentType: string | null; bytes: Buffer | null } | null = null;
    await page.route("**/api/books/qa_owner_book/cover", async (route) => {
      const request = route.request();
      if (request.method() !== "PUT") return route.fallback();
      sent = { contentType: await request.headerValue("content-type"), bytes: request.postDataBuffer() };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { imagePath: "/style-previews/watercolor.png", uploaded: true },
        }),
      });
    });

    await openHero(page, "?edit=1");
    await page.getByTestId("owner-book-open").tap();
    await startReading(page, "tap");

    await page.getByRole("button", { name: "表紙を写真に差し替え" }).tap();
    const panel = page.getByRole("group", { name: "表紙を自分の写真にかえる" });
    await expect(panel).toBeVisible();
    await expect(panel.getByText(/写っている人の了承を得た写真/)).toBeVisible();
    // 紙は画面の中に収まり、ボタンは指で押せる大きさ。1 画面のリーダーは伸びない。
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect((await panel.getByRole("button", { name: "写真をえらぶ" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole("button", { name: "つぎ" })).toBeInViewport({ ratio: 1 });
    await shot(page, "owner-375-photo-panel");

    // JPEG ではなく、わざと大きめの絵を選ぶ: 送られるのは縮めた PNG。
    await panel.locator('input[type="file"]').setInputFiles("public/lp/generated/reunion-party-wide.png");
    await expect(panel).toHaveCount(0, { timeout: 30_000 });

    expect(sent).not.toBeNull();
    const upload = sent as unknown as { contentType: string | null; bytes: Buffer | null };
    expect(upload.contentType).toBe("image/png");
    const bytes = upload.bytes!;
    expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(bytes.length).toBeLessThanOrEqual(4 * 1024 * 1024);
    // 長辺は 1536px 以下に縮めてある（IHDR の幅・高さ）。
    expect(Math.max(bytes.readUInt32BE(16), bytes.readUInt32BE(20))).toBeLessThanOrEqual(1536);

    // 表紙が替わり、次に開くと「AIの絵にもどす」が出る。
    await expect(page.locator(".book-viewer .archive-cover__art")).toHaveAttribute(
      "src",
      /^\/style-previews\/watercolor\.png\?v=\d+$/
    );
    await page.getByRole("button", { name: "表紙を写真に差し替え" }).tap();
    await expect(page.getByRole("button", { name: "AIの絵にもどす" })).toBeVisible();
    await expect(page.getByText("あなたの写真")).toBeVisible();
    await shot(page, "owner-375-photo-replaced");
  });
});

test.describe("a book that is not on a shelf", () => {
  test.use({ locale: "ja-JP", viewport: { width: 390, height: 844 } });

  test("has no volume tag and names the page instead of a shelf", async ({ page }) => {
    await openHero(page, "?shelf=0");
    await expect(page.getByTestId("owner-book-cover").locator(".archive-cover__badge")).toHaveCount(0);
    await expect(page.getByText("おもいでの一冊")).toBeVisible();
  });
});

test.describe("English on the narrowest phone", () => {
  test.use({ locale: "en-US", viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("keeps the hero and the reader inside the screen", async ({ page }) => {
    test.slow();
    await openHero(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await page.getByTestId("owner-book-open").tap();
    await startReading(page, "tap");
    // exact: dev の「Open Next.js Dev Tools」ボタンにも "Next" が含まれる。
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText("← Swipe to turn →")).toBeVisible();

    // 上の帯の「CLOSE / とじる」と「Likes & comments」は重ならず、文字も切れない。
    const close = (await page.getByTestId("shelf-archive-sheet-close").boundingBox())!;
    const shareLink = page.getByRole("link", { name: "Likes & comments" });
    const linkBox = (await shareLink.boundingBox())!;
    expect(linkBox.x).toBeGreaterThanOrEqual(close.x + close.width);
    expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(320);
    expect(await shareLink.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await shot(page, "owner-320-en-reader");
  });
});

// 本物のページ（Prisma + ローカル D1 + 所有者クッキー）。No. 札が棚と同じ番号になること:
// 同じ棚に 2 冊（古い順に No.01・No.02）を置き、新しい方の持ち主として /book を開く。
test.describe("the real /book page (local D1)", () => {
  test.skip(!isLocalApp(), "requires a local app bound to local D1");
  test.skip(!isLocalD1Available(), "local D1 is not available");
  test.describe.configure({ timeout: 180_000 });
  test.use({ locale: "ja-JP", viewport: { width: 390, height: 844 }, actionTimeout: 30_000 });

  let seeded: SeededShelfBook;
  const second = {
    interviewId: testCuid(),
    bookId: testCuid(),
    shareUuid: crypto.randomUUID(),
    title: `E2E 二冊目 ${Date.now()}`,
  };

  test.beforeAll(() => {
    seeded = seedShelfWithBook({ title: `E2E 一冊目 ${Date.now()}` });
    const now = new Date().toISOString();
    executeLocalD1(
      [
        `UPDATE Book SET createdAt = '2026-01-01T00:00:00.000+00:00' WHERE id = ${sqlText(seeded.bookId)}`,
        `INSERT INTO Interview (id, status, shelfId, authorName, ownerTokenSalt, updatedAt) VALUES (${sqlText(second.interviewId)}, 'completed', ${sqlText(seeded.shelfId)}, '二冊目の人', ${sqlText(crypto.randomUUID())}, ${sqlText(now)})`,
        `INSERT INTO Book (id, interviewId, title, authorName, ownerTokenSalt, status, createdAt, updatedAt) VALUES (${sqlText(second.bookId)}, ${sqlText(second.interviewId)}, ${sqlText(second.title)}, '二冊目の人', ${sqlText(crypto.randomUUID())}, 'completed', '2026-02-01T00:00:00.000+00:00', ${sqlText(now)})`,
        `INSERT INTO Page (id, bookId, pageIndex, text, imageStatus) VALUES (${sqlText(testCuid())}, ${sqlText(second.bookId)}, 0, '二冊目の1ページ目です。', 'failed')`,
        `INSERT INTO ShelfBook (id, shelfId, bookId) VALUES (${sqlText(testCuid())}, ${sqlText(seeded.shelfId)}, ${sqlText(second.bookId)})`,
        `INSERT INTO ShareLink (id, bookId, uuid, isPublic, expiresAt) VALUES (${sqlText(testCuid())}, ${sqlText(second.bookId)}, ${sqlText(second.shareUuid)}, 1, '2099-12-31T00:00:00.000+00:00')`,
      ].join("; ")
    );
  });

  test.afterAll(() => {
    executeLocalD1(
      [
        `DELETE FROM ShelfBook WHERE bookId = ${sqlText(second.bookId)}`,
        `DELETE FROM Book WHERE interviewId = ${sqlText(second.interviewId)}`,
        `DELETE FROM Interview WHERE id = ${sqlText(second.interviewId)}`,
      ].join("; ")
    );
    seeded?.cleanup();
  });

  test("numbers the cover like the shelf and opens the sheet", async ({ page }) => {
    test.slow();
    await page.goto(`/api/dev/simulate-payment?claim=${second.bookId}`);
    await page.goto(`/book/${second.bookId}`);
    await expect(page.getByRole("heading", { level: 1, name: second.title })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("owner-book-cover").locator(".archive-cover__badge")).toHaveText("No.02");
    await expect(page.getByText(seeded.shelfName).first()).toBeVisible();
    await expect(page.getByText("No.02 / 二冊目の人")).toBeVisible();
    await shot(page, "owner-real-390-hero");

    await page.getByTestId("owner-book-open").click();
    await expect(page.getByTestId("shelf-archive-sheet")).toHaveAttribute("open", "");
    await expect(page.getByTestId("shelf-archive-excerpt")).toContainText("二冊目の1ページ目です。");

    // 棚のページでも同じ本が No.02 に並んでいる。
    await page.goto(`/shelf/${seeded.shelfShareUuid}`);
    await expect(page.getByRole("navigation", { name: "この棚の絵本一覧" })).toBeAttached({ timeout: 60_000 });
    const titles = await page
      .getByRole("navigation", { name: "この棚の絵本一覧" })
      .getByRole("link")
      .allInnerTexts();
    expect(titles.findIndex((text) => text.includes(second.title))).toBe(1);
  });
});

test.describe("desktop", () => {
  test.use({ locale: "ja-JP", viewport: { width: 1280, height: 800 } });

  // 編集の案内（ボタンと説明）は、背の低いノート PC でもスクロールせずに見える。
  for (const height of [800, 720]) {
    test(`shows where to edit on the first screen (1280x${height})`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height });
      await openHero(page, "?edit=1");
      await expect(page.getByRole("button", { name: "絵本を編集" })).toBeInViewport({ ratio: 1 });
      await expect(
        page.getByText("タイトル・本文・プロフィールを編集できます。表紙や本文のイラストは、自分の写真に差し替えられます。")
      ).toBeInViewport({ ratio: 1 });
      await shot(page, `owner-1280x${height}-edit-guide`);
    });
  }

  test("opens from the cover and reads the two-page spread on the sheet", async ({ page }) => {
    test.slow();
    await openHero(page);
    await shot(page, "owner-1280-hero");

    await page.getByTestId("owner-book-cover").click();
    const sheet = page.getByTestId("shelf-archive-sheet");
    await expect(sheet).toHaveAttribute("open", "");
    await startReading(page, "click");
    // シートの「とじる」は読み始めても隠れない。
    await expect(page.getByTestId("shelf-archive-sheet-close")).toBeInViewport();

    await page.getByRole("button", { name: "つぎ" }).click();
    await expect(page.locator(".picture-book-spread")).toBeVisible();
    await expect(page.locator(".book-viewer__page")).toHaveText("1-2 / 5");
    await shot(page, "owner-1280-spread");

    await page.keyboard.press("Escape");
    await expect(sheet).not.toHaveAttribute("open", "", { timeout: 5_000 });
    await expect(page.getByTestId("owner-book-open")).toBeFocused();
  });

  test("Esc while editing the title cancels the edit, not the whole sheet", async ({ page }) => {
    test.slow();
    await openHero(page, "?edit=1");
    await page.getByTestId("owner-book-open").click();
    const sheet = page.getByTestId("shelf-archive-sheet");
    await expect(sheet).toHaveAttribute("open", "");
    await startReading(page, "click");

    await page.getByRole("button", { name: "タイトルを編集できます" }).click();
    const input = page.getByRole("textbox", { name: "絵本のタイトル" });
    await input.fill("打ちかけの題名");
    await page.keyboard.press("Escape");

    // 本物の <dialog> も Esc で閉じない。編集だけが取り消され、フォーカスは「編集」へ戻る。
    await page.waitForTimeout(600);
    await expect(sheet).toHaveAttribute("open", "");
    await expect(input).toHaveCount(0);
    await expect(page.getByTestId("shelf-inline-reader")).toBeVisible();
    await expect(page.getByRole("button", { name: "タイトルを編集できます" })).toBeFocused();

    // 編集を開いたまま余白を押して（フォーカスが入力欄の外へ出て）から Esc でも、閉じない。
    await page.getByRole("button", { name: "タイトルを編集できます" }).click();
    await input.fill("まだ保存していない題名");
    await page.getByTestId("shelf-inline-reader").click({ position: { x: 4, y: 4 } });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await expect(sheet).toHaveAttribute("open", "");
    await expect(input).toHaveValue("まだ保存していない題名");

    // リーダーの外（シートの左の余白）を押してから Esc を 2 回。Chrome は、操作を
    // はさまない 2 回目の Esc の cancel を止めさせない。閉じる要求そのものが起きない
    // ので、それでもシートと打った題名は残る。
    await page.mouse.click(40, 400);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await expect(sheet).toHaveAttribute("open", "");
    await expect(input).toHaveValue("まだ保存していない題名");
    await page.getByRole("button", { name: "取消" }).click();

    // 何も編集していなければ、Esc でシートが閉じる。
    await page.keyboard.press("Escape");
    await expect(sheet).not.toHaveAttribute("open", "", { timeout: 5_000 });

    // ブラウザがシートを自分で閉じても（後始末が走って）ページは動き、開き直せる。
    await page.getByTestId("owner-book-open").click();
    await expect(sheet).toHaveAttribute("open", "");
    await page.waitForTimeout(1_200);
    await sheet.evaluate((dialog) => (dialog as HTMLDialogElement).close());
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("");
    await page.getByTestId("owner-book-open").click();
    await expect(sheet).toHaveAttribute("open", "");
  });
});

// 縦長（1024x1536）の絵。リポジトリに入っているものを使う（public/lp/generated/ は未追跡）。
const PORTRAIT_IMAGE_PATH = "/lp/covers/life/classA-firefighter.webp";
const PORTRAIT_IMAGE_FILE = `public${PORTRAIT_IMAGE_PATH}`;

/** 描かれる絵の大きさ（object-fit: contain のとき）と、その枠。 */
async function drawnFit(img: Locator) {
  return img.evaluate((node: HTMLImageElement) => {
    const frame = node.getBoundingClientRect();
    const scale = Math.min(frame.width / node.naturalWidth, frame.height / node.naturalHeight);
    return {
      frameWidth: frame.width,
      frameHeight: frame.height,
      drawnWidth: node.naturalWidth * scale,
      drawnHeight: node.naturalHeight * scale,
    };
  });
}

// 2026-11-26 の報告: 縦の写真をページの絵にすると、スマホの横長の枠で顔が切れた。
// 2026-12-05 の報告: 生成した縦長の絵でも、人物の頭が切れた（画像モデルは横長・縦長・4:3 を
// ばらばらに返す）。写真も生成した絵も全体を見せる（余りはぼかした同じ絵で埋める）。
test.describe("a portrait picture on a phone page", () => {
  test.use({ locale: "ja-JP", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a generated portrait picture is shown whole inside the wide picture frame", async ({ page }) => {
    test.slow();
    // 1ページ目の生成した絵を、縦長（1024x1536）の絵に差し替えて返す。
    await page.route("**/style-previews/storybook.png", (route) =>
      route.fulfill({ path: PORTRAIT_IMAGE_FILE, contentType: "image/webp" })
    );

    await openHero(page);
    await page.getByTestId("owner-book-open").tap();
    await startReading(page, "tap");
    await page.getByRole("button", { name: "つぎ" }).tap();
    // めくりのアニメーションが終わってから測る。
    await expect(page.locator(".page-turn-overlay")).toHaveCount(0);

    const picture = page.getByRole("img", { name: "1ページ目のイラスト" });
    await expect(picture).toHaveCSS("object-fit", "contain");
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1024);

    // 枠の高さいっぱいで、幅は枠に収まる = 上（頭）も下も切れていない。
    const fit = await drawnFit(picture);
    expect(fit.frameHeight).toBeGreaterThan(100);
    expect(fit.drawnHeight).toBeCloseTo(fit.frameHeight, 0);
    expect(fit.drawnWidth).toBeLessThan(fit.frameWidth);
    await expect(page.locator(".mobile-book-page .page-photo__backdrop")).toHaveAttribute("aria-hidden", "true");
    await expect(page.getByRole("button", { name: "つぎ" })).toBeInViewport({ ratio: 1 });
    await shot(page, "owner-390-portrait-generated-page");
  });

  test("the owner's portrait photo is shown whole inside the wide picture frame", async ({ page }) => {
    test.slow();
    await page.route("**/api/books/qa_owner_book/pages/qa-owner-page-0/image", async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        // 1024x1536 の縦長の絵を「写真」として返す。
        body: JSON.stringify({ success: true, data: { imagePath: PORTRAIT_IMAGE_PATH, uploaded: true } }),
      });
    });

    await openHero(page, "?edit=1");
    await page.getByTestId("owner-book-open").tap();
    await startReading(page, "tap");
    await page.getByRole("button", { name: "つぎ" }).tap();

    await page.getByRole("button", { name: "このページの絵を写真に差し替え" }).tap();
    const panel = page.getByRole("group", { name: "1ページ目の絵を自分の写真にかえる" });
    await panel.locator('input[type="file"]').setInputFiles(PORTRAIT_IMAGE_FILE);
    await expect(panel).toHaveCount(0, { timeout: 30_000 });

    const photo = page.getByRole("img", { name: "1ページ目のイラスト" });
    await expect(photo).toHaveAttribute("src", new RegExp(`^${PORTRAIT_IMAGE_PATH}\\?v=\\d+$`));
    await expect(photo).toHaveCSS("object-fit", "contain");
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

    // 描かれる絵の大きさ（contain）: 枠の高さいっぱいで、幅は枠に収まる = どこも切れていない。
    const fit = await drawnFit(photo);
    expect(fit.frameHeight).toBeGreaterThan(100);
    expect(fit.drawnHeight).toBeCloseTo(fit.frameHeight, 0);
    expect(fit.drawnWidth).toBeLessThan(fit.frameWidth);
    // 余白を埋めるぼかしは飾り（読み上げに出ない）。
    await expect(page.locator(".mobile-book-page .page-photo__backdrop")).toHaveAttribute("aria-hidden", "true");
    await expect(page.getByRole("button", { name: "つぎ" })).toBeInViewport({ ratio: 1 });
    await shot(page, "owner-390-portrait-photo-page");
  });
});
