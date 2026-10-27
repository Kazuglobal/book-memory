import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import {
  insertShelfPack,
  isLocalApp,
  isLocalD1Available,
  resetLocalRateLimits,
  seedShelfWithBook,
  setShelfPackStatus,
  testCuid,
  type SeededShelfBook,
} from "./support/localD1";

// Release-readiness E2E (fix queue 2026-09-27, E-2) against local D1 with no
// Gemini and no Stripe: state is seeded directly, owner cookies come from the
// dev-only claim route, and the one Stripe hop (Checkout creation) is mocked.
test.use({ locale: "ja-JP" });
// A cold `next dev` compiles each route on first visit.
test.use({ actionTimeout: 30_000 });
const slowExpect = expect.configure({ timeout: 30_000 });

test.describe("release flows (local D1)", () => {
  test.skip(!isLocalApp(), "requires a local app bound to local D1");
  test.skip(!isLocalD1Available(), "local D1 is not available");
  test.describe.configure({ timeout: 180_000 });

  test.describe("pre-checkout funnel", () => {
    let seeded: SeededShelfBook;
    test.beforeEach(() => {
      seeded = seedShelfWithBook({ includeBook: false, answeredTurns: 3 });
    });
    test.afterEach(() => seeded?.cleanup());

    test("style → plan → Checkout request carries the interview, style, plan and email", async ({
      page,
    }) => {
      await page.goto(`/api/dev/simulate-payment?interview=${seeded.interviewId}`);
      await slowExpect(page).toHaveURL(new RegExp(`/style-select/${seeded.interviewId}$`));

      await page.getByRole("button", { name: /水彩画/ }).click();
      await page.getByRole("button", { name: /この絵柄でプランを選ぶ/ }).click();
      await slowExpect(page).toHaveURL(
        new RegExp(`/plan-select/${seeded.interviewId}\\?style=watercolor$`),
      );

      // Stripe-hosted Checkout is out of scope: answer /api/checkout locally
      // and send the browser to the app's own cancel page instead.
      let checkoutBody: Record<string, unknown> | null = null;
      await page.route("**/api/checkout", async (route) => {
        checkoutBody = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: { checkoutUrl: "/checkout/cancel" },
          }),
        });
      });

      await page.locator("#checkout-email").fill("buyer@example.com");
      await page.getByRole("button", { name: "お支払いへ進む" }).click();

      await slowExpect(page).toHaveURL(/\/checkout\/cancel$/);
      expect(checkoutBody).toMatchObject({
        interviewId: seeded.interviewId,
        illustrationStyle: "watercolor",
        email: "buyer@example.com",
      });
      expect(typeof (checkoutBody as Record<string, unknown> | null)?.plan).toBe("string");
    });
  });

  test.describe("organizer returns from shelf-pack Checkout (F-1)", () => {
    let seeded: SeededShelfBook;
    test.beforeEach(() => {
      seeded = seedShelfWithBook({ includeBook: false });
    });
    test.afterEach(() => seeded?.cleanup());

    test("shows 'confirming' until the webhook marks the pack paid, then 'confirmed'", async ({
      page,
    }) => {
      const packId = insertShelfPack(seeded.shelfId, "pending");
      // Organizer cookie for the seeded shelf, then the Stripe return URL.
      await page.goto(`/api/dev/simulate-payment?shelf=${seeded.shelfId}`);
      await page.goto(`/shelf/${seeded.shelfShareUuid}?pack=success`);

      await slowExpect(page.getByText(/お支払いを確認しています/)).toBeVisible();
      // A second purchase is blocked while the first is being confirmed.
      await slowExpect(
        page.getByRole("button", { name: /人分をまとめて支払う/ }),
      ).toBeDisabled();

      // The webhook marks the pack paid. Leave the page first: its 3s polling
      // and this helper's `wrangler d1 execute` are two local processes on one
      // SQLite file, and a collision surfaces as a server error in the page.
      // (Production D1 is one managed store; the polling itself is covered by
      // src/__tests__/shelf-pack-return.test.tsx.)
      await page.goto("about:blank");
      setShelfPackStatus(packId, "paid");
      await page.goto(`/shelf/${seeded.shelfShareUuid}?pack=success`);
      await slowExpect(page.getByText(/お支払いが完了しました/)).toBeVisible();
      // The return parameter is cleared once confirmed.
      await slowExpect(page).toHaveURL(new RegExp(`/shelf/${seeded.shelfShareUuid}$`));
    });

    test("shows 'cancelled' after returning from a cancelled Checkout", async ({ page }) => {
      await page.goto(`/api/dev/simulate-payment?shelf=${seeded.shelfId}`);
      await page.goto(`/shelf/${seeded.shelfShareUuid}?pack=cancel`);
      await slowExpect(page.getByText(/お支払いはキャンセルされました/)).toBeVisible();
    });
  });

  test.describe("failed generation (F-3)", () => {
    let seeded: SeededShelfBook;
    test.beforeEach(() => {
      seeded = seedShelfWithBook({ status: "failed", onShelf: false, publicShare: false });
    });
    test.afterEach(() => seeded?.cleanup());

    test("the failure screen explains the refund and leads back to the library", async ({
      page,
    }) => {
      await page.goto(`/api/dev/simulate-payment?claim=${seeded.bookId}`);
      await slowExpect(page).toHaveURL(new RegExp(`/generate/${seeded.bookId}$`));

      await slowExpect(page.getByText(/お支払いは自動で返金されます/)).toBeVisible();
      // UX-02 / UX-R02: a way to make the book again, and no promise of progress.
      await expect(page.getByRole("link", { name: "もう一度作る" })).toHaveAttribute(
        "href",
        `/style-select/${seeded.interviewId}`
      );
      await expect(page.getByText("完成すると、自動で絵本を表示します")).toHaveCount(0);
      await expect(page.getByRole("progressbar")).toHaveCount(0);
      await page.getByRole("link", { name: "マイライブラリへ" }).click();
      await slowExpect(page).toHaveURL(/\/library$/);
    });

    test("the owner opening the failed book's page lands on the failure screen, not a 404", async ({
      page,
    }) => {
      await page.goto(`/api/dev/simulate-payment?claim=${seeded.bookId}`);
      await page.goto(`/book/${seeded.bookId}`);
      await slowExpect(page).toHaveURL(new RegExp(`/generate/${seeded.bookId}$`));
      await slowExpect(page.getByRole("link", { name: "もう一度作る" })).toBeVisible();
    });
  });

  test.describe("magic-link recovery (H-1)", () => {
    // The local console email driver prints the recovery link to the dev
    // server's stdout; the test reads it from the log the server writes.
    const devLog = process.env.E2E_DEV_LOG;
    test.skip(!devLog, "set E2E_DEV_LOG to the dev server's log file");

    let seeded: SeededShelfBook;
    let email: string;
    test.beforeEach(() => {
      // POST, GET and redeem each spend the per-IP recovery budget (5 / 10 min).
      resetLocalRateLimits(["book:recover"]);
      email = `e2e-${testCuid()}@example.com`;
      seeded = seedShelfWithBook({ paymentEmail: email });
    });
    test.afterEach(() => seeded?.cleanup());

    test("a new browser gets the book back through the emailed link", async ({ page }) => {
      await page.goto("/recover");
      await page.locator("#recovery-email").fill(email);
      await page.getByRole("button", { name: "復元リンクを送る" }).click();

      let link: string | null = null;
      await expect
        .poll(
          () => {
            const log = readFileSync(devLog as string, "utf8");
            const at = log.lastIndexOf(`to=${email}`);
            if (at === -1) return null;
            link =
              log.slice(at).match(/https?:\/\/\S+\/api\/books\/recover\?token=\S+/)?.[0] ??
              null;
            return link;
          },
          { timeout: 30_000 },
        )
        .not.toBeNull();

      await page.goto(link as unknown as string);
      const confirm = page.getByRole("button", { name: "絵本へのアクセスを復元する" });
      if (await confirm.isVisible().catch(() => false)) {
        await confirm.click();
      }

      await slowExpect(page).toHaveURL(/\/library\?recovered=1$/);
      await slowExpect(page.getByText(/1冊の絵本を復元しました/)).toBeVisible();
      // F-4+: the recovered book's shelf is one click away.
      await slowExpect(
        page.getByRole("link", { name: `『${seeded.shelfName}』の本棚へ →` }),
      ).toHaveAttribute("href", `/shelf/${seeded.shelfShareUuid}`);
    });
  });

  test.describe("join page", () => {
    let seeded: SeededShelfBook;
    test.beforeEach(() => {
      seeded = seedShelfWithBook({ answerDeadline: "2020-01-10" });
    });
    test.afterEach(() => seeded?.cleanup());

    test("after the deadline it still lets people join, and links to everyone's shelf (F-5, F-4+)", async ({
      page,
    }) => {
      await page.goto(`/join/${seeded.joinToken}`);

      await slowExpect(page.getByText(/今からでも参加できます/)).toBeVisible();
      await slowExpect(page.locator("#author-name")).toBeEnabled();
      await slowExpect(
        page.getByRole("link", { name: `『${seeded.shelfName}』のみんなの本棚をのぞく →` }),
      ).toHaveAttribute("href", `/shelf/${seeded.shelfShareUuid}`);
    });
  });
});
