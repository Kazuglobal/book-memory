import { test, expect } from "@playwright/test";

// 3D本棚のスモーク。/shelf/[shareUuid] は Prisma と所有者クッキーに
// ぶら下がったサーバコンポーネントなので、DB非依存の QA ハーネス
// /qa/shelf-3d 上で「棚を送る → 開く → めくる → 戻る」を通す。
// 絵本の中身だけはクライアントの fetch なのでルートモックで差し替える。

// src/app/qa/shelf-3d/page.tsx と一致させること。
const QA_SHARE_UUID = "22222222-3333-4444-8555-666666666666";
const FIRST_TITLE = "夕暮れの体育館と約束";
const SECOND_TITLE = "はじめての遠足";

test.use({
  // ロケールは必ず固定する。Playwright の chromium は既定が en-US なので、
  // 指定しないとアプリが英語で描かれ、日本語のラベルを探す assertion が
  // 「要素が無い」で落ちる（原因が非常に分かりにくい）。
  locale: "ja-JP",
  // headless chromium は既定で WebGL が出ないことがある。SwiftShader を
  // 明示的に許可して、3D経路そのものを踏めるようにする。
  launchOptions: {
    args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
  },
});

const SHARE_PAYLOAD = {
  success: true,
  data: {
    uuid: QA_SHARE_UUID,
    isPublic: true,
    expiresAt: "2099-01-01T00:00:00.000Z",
    book: {
      id: "qa_shelf_book_1",
      title: FIRST_TITLE,
      authorName: "QA Reader",
      illustrationStyle: "storybook",
      status: "completed",
      createdAt: "2026-05-02T00:00:00.000Z",
      pages: [0, 1, 2, 3].map((pageIndex) => ({
        id: `qa-page-${pageIndex}`,
        pageIndex,
        text: `${pageIndex + 1}ページ目の本文です。体育館のうしろの扉から、夕陽がまっすぐに差しこんでいました。`,
        imagePath: "/style-previews/storybook.png",
        imageStatus: "completed",
      })),
    },
  },
};

test.describe("3D bookshelf", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/share/*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(SHARE_PAYLOAD),
      });
    });
  });

  test("browses the shelf, opens a book in 3D and turns a page", async ({ page }) => {
    test.slow();
    await page.goto("/qa/shelf-3d");

    // HUD は SSR された時点でボタンごと存在するが、ハイドレーションが
    // 終わるまでクリックしても何も起きない。canvas は WebGL 判定
    // （＝クライアント側の effect）を通ってから初めて現れるので、
    // これを準備完了の合図として使う。
    const canvas = page.locator("canvas");
    const fallbackNotice = page.getByText(
      "お使いの環境では3D表示が使えないため、一覧で表示しています。"
    );
    await expect(canvas.or(fallbackNotice).first()).toBeVisible({ timeout: 30_000 });

    if ((await fallbackNotice.count()) > 0) {
      // WebGL が使えない実行環境ではカード一覧にフォールバックする。
      // それ自体が正しい挙動なので、3D経路の検証だけを飛ばす。
      test.skip(true, "WebGL unavailable in this browser; fallback list verified instead");
      return;
    }

    await expect(page.getByTestId("shelf3d-stage")).toBeVisible();

    // 新着順の先頭が最初に引き出されている。
    await expect(page.getByRole("heading", { name: FIRST_TITLE })).toBeVisible();
    await expect(page.getByText("1 / 3")).toBeVisible();

    // 棚を1冊送る。
    await page.getByRole("button", { name: "つぎの絵本" }).click();
    await expect(page.getByRole("heading", { name: SECOND_TITLE })).toBeVisible();
    await expect(page.getByText("2 / 3")).toBeVisible();

    // 読む。3Dのまま見開きになる（別ページへ遷移しない）。
    await page.getByTestId("shelf3d-read").click();
    await expect(page.getByRole("button", { name: "つぎのページ" })).toBeVisible();
    await expect(page.getByTestId("shelf3d-spread")).toHaveText("1 / 3 見開き");
    expect(new URL(page.url()).pathname).toBe("/qa/shelf-3d");

    // canvas は読み上げできないので、状態は必ず DOM 側にも出す。
    await expect(page.getByTestId("shelf3d-announce")).toHaveText(
      `${SECOND_TITLE} を読んでいます。1 / 3 見開き`
    );

    // ページをめくる。
    await page.getByRole("button", { name: "つぎのページ" }).click();
    await expect(page.getByTestId("shelf3d-spread")).toHaveText("2 / 3 見開き");

    // 棚に戻る。
    await page.getByRole("button", { name: "棚にもどる" }).click();
    await expect(page.getByTestId("shelf3d-read")).toBeVisible();
  });

  test("keeps every book reachable as a plain link", async ({ page }) => {
    await page.goto("/qa/shelf-3d");

    // 3Dが動く環境でも動かない環境でも、リンクは必ず存在する。
    const link = page.getByRole("link", { name: new RegExp(FIRST_TITLE) }).first();
    await expect(link).toHaveAttribute("href", `/share/${QA_SHARE_UUID}`);
  });
});
