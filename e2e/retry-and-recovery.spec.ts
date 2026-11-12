import { expect, test, type Page } from "@playwright/test";
import {
  executeLocalD1,
  isLocalApp,
  isLocalD1Available,
  seedShelfWithBook,
  sqlText,
  type SeededShelfBook,
} from "./support/localD1";

// Audit 2026-11-12 (docs/review/security-ux-audit-2026-11-12.md): the screens a
// reader lands on after something went wrong must say what is true and offer
// the step that works — at phone and desktop widths, in both languages.

const VIEWPORTS = [
  { name: "narrow", width: 320, height: 640 },
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

const LOCALES = ["ja", "en"] as const;

const TEXT = {
  ja: {
    pendingNotice: "回答は保存されています。次の質問をまだお届けできていません。",
    pendingRetry: "次の質問を受け取る",
    answerBox: "あなたの回答",
    unclaimedTitle: /お支払いは完了しています/,
    recoverLink: "購入した絵本を復元する",
    busy: /数分おいて、メールのリンクをもう一度開いてください/,
    nextQuestion: "そのとき、どんな気持ちでしたか？",
  },
  en: {
    pendingNotice: "Your answer is saved. The next question hasn't reached you yet.",
    pendingRetry: "Get the next question",
    answerBox: "Your answer",
    unclaimedTitle: /Your payment is complete/,
    recoverLink: "Restore a purchased book",
    busy: /wait a few minutes and open the link in your email again/,
    nextQuestion: "How did that make you feel?",
  },
} as const;

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
}

const shot = (name: string) => `scratch/audit-2026-11-12/screens/${name}.png`;

for (const viewport of VIEWPORTS) {
  for (const locale of LOCALES) {
    const label = `${viewport.name} / ${locale}`;
    const text = TEXT[locale];

    test.describe(`after something went wrong (${label})`, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height } });

      test.beforeEach(async ({ context, baseURL }) => {
        await context.addCookies([{ name: "NEXT_LOCALE", value: locale, url: baseURL! }]);
      });

      test("an answer without its next question offers to fetch it", async ({ page }) => {
        test.skip(!isLocalApp(), "requires a local app bound to local D1");
        test.skip(!isLocalD1Available(), "local D1 is not available");

        // One question, one saved answer, interview still open: what a failed
        // next-question call leaves behind.
        const seeded: SeededShelfBook = seedShelfWithBook({ includeBook: false, answeredTurns: 1 });
        executeLocalD1(
          `UPDATE Interview SET status = 'active' WHERE id = ${sqlText(seeded.interviewId)}`
        );

        try {
          await page.goto(`/api/dev/simulate-payment?interview=${seeded.interviewId}`);
          // The next question comes from the AI; answer for it here.
          let sent: unknown = null;
          await page.route(`**/api/interviews/${seeded.interviewId}/turns`, async (route) => {
            sent = route.request().postDataJSON();
            await route.fulfill({
              json: {
                success: true,
                data: {
                  userTurn: { id: "u1", turnIndex: 1, role: "user", content: sent && (sent as { content: string }).content },
                  assistantTurn: { id: "a2", turnIndex: 2, role: "assistant", content: text.nextQuestion },
                  isComplete: false,
                },
              },
            });
          });

          await page.goto(`/interview/${seeded.interviewId}`);
          await expect(page.getByText(text.pendingNotice)).toBeVisible();
          await expect(page.getByRole("textbox", { name: text.answerBox })).toHaveCount(0);
          await expectNoHorizontalOverflow(page);
          await page.screenshot({ path: shot(`interview-pending-${viewport.name}-${locale}`), fullPage: true });

          const retry = page.getByRole("button", { name: text.pendingRetry });
          const box = await retry.boundingBox();
          expect(box!.height, "retry button height").toBeGreaterThanOrEqual(44);
          // A cold dev server may still be hydrating: a key press before the
          // handler is attached is lost, so press until the question arrives.
          await expect(async () => {
            if (await retry.count()) await retry.press("Enter");
            await expect(page.getByText(text.nextQuestion)).toBeVisible({ timeout: 2000 });
          }).toPass({ timeout: 30_000 });
          expect(sent).toMatchObject({ turnIndex: 1 });
          await expect(page.getByRole("textbox", { name: text.answerBox })).toBeFocused();
          await expectNoHorizontalOverflow(page);
        } finally {
          seeded.cleanup();
        }
      });

      test("a paid session this browser cannot claim leads to recovery", async ({ page }) => {
        await page.route("**/api/checkout/verify**", (route) =>
          route.fulfill({ json: { success: true, data: { status: "paid" } } })
        );
        await page.goto("/checkout/success?session_id=cs_test_unclaimed");

        await expect(page.getByRole("heading", { name: text.unclaimedTitle })).toBeVisible();
        const recover = page.getByRole("link", { name: text.recoverLink });
        await expect(recover).toHaveAttribute("href", "/recover");
        await expectNoHorizontalOverflow(page);
        await page.screenshot({ path: shot(`success-unclaimed-${viewport.name}-${locale}`), fullPage: true });
      });

      test("a rate-limited recovery link explains the wait", async ({ page }) => {
        await page.goto("/recover?error=busy");
        await expect(page.getByRole("alert").filter({ hasText: text.busy })).toBeVisible();
        await expectNoHorizontalOverflow(page);
        await page.screenshot({ path: shot(`recover-busy-${viewport.name}-${locale}`), fullPage: true });
      });

      test("the create-shelf button shows a focus ring that stands out", async ({ page }) => {
        await page.goto("/shelf/new");
        const submit = page.locator(".shelf-create-submit");
        // The button is disabled until a name is given and the terms accepted.
        await page.locator(".shelf-create-input").first().fill("3年B組");
        await page.getByRole("checkbox").first().check();
        await expect(submit).toBeEnabled();
        // :focus-visible needs keyboard focus: Tab forward from the checkbox.
        await page.getByRole("checkbox").first().focus();
        await expect(async () => {
          await page.keyboard.press("Tab");
          await expect(submit).toBeFocused({ timeout: 500 });
        }).toPass({ timeout: 10_000 });
        const outline = await submit.evaluate((element) => {
          const style = getComputedStyle(element);
          return { color: style.outlineColor, width: style.outlineWidth, style: style.outlineStyle };
        });
        expect(outline).toEqual({ color: "rgb(162, 85, 47)", width: "3px", style: "solid" });
        await submit.scrollIntoViewIfNeeded();
        await page.screenshot({ path: shot(`focus-ring-${viewport.name}-${locale}`) });
      });
    });
  }
}
