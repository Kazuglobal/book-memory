import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import {
  devices,
  expect,
  test,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import {
  executeLocalD1,
  isLocalApp,
  isLocalD1Available,
  seedShelfWithBook,
  sqlText,
  testCuid,
  type SeededShelfBook,
} from "./support/localD1";
import { measureUx, settle, type UxMetrics } from "./support/uxMetrics";

// UX sweep (docs/review/ux-audit-2026-10-27.md): every route × viewport ×
// locale is opened and checked for horizontal overflow, interactive targets
// under 24px, axe serious/critical violations, console errors and <html lang>.
//   UX_SWEEP=audit  records everything (JSON + full-page screenshots) under
//                   scratch/ux-audit-2026-10-27/<UX_SWEEP_LABEL>/ without failing.
//   (default)       asserts those invariants with expect.soft.
// DB-backed routes are seeded into local D1 (no Gemini, no Stripe), so this
// runs only against the local dev server, serially:
//   E2E_BASE_URL=http://localhost:3100 npx playwright test e2e/ux-sweep.spec.ts --workers=1

const AUDIT = process.env.UX_SWEEP === "audit";
const OUT_DIR = path.join(
  process.cwd(),
  "scratch",
  "ux-audit-2026-10-27",
  process.env.UX_SWEEP_LABEL ?? "run",
);

const MOBILE_UA = devices["Pixel 7"].userAgent;
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: MOBILE_UA },
  narrow: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, userAgent: MOBILE_UA },
} as const;
type ViewportName = keyof typeof VIEWPORTS;
type Locale = "ja" | "en";

// Dev-only chatter that says nothing about the app.
const CONSOLE_NOISE =
  /Download the React DevTools|\[HMR\]|\[Fast Refresh\]|GL Driver Message|GPU stall due to ReadPixels/i;
const MISSING_UUID = "00000000-0000-4000-8000-000000000000";

interface Route {
  name: string;
  path: string;
  /** Only visit in this locale (e.g. /en/... pages fix their own language). */
  only?: Locale;
  /** Expected final document status; checked only when set. */
  status?: number;
  /** Console errors this state is expected to log (e.g. a missing share's API 404). */
  allowConsole?: RegExp;
}

interface Seeds {
  visitor: SeededShelfBook;
  owner: SeededShelfBook;
  organizer: SeededShelfBook;
  preCheckout: SeededShelfBook;
  active: SeededShelfBook;
  generating: SeededShelfBook;
  failed: SeededShelfBook;
  partial: SeededShelfBook;
  closed: SeededShelfBook;
}

// Visited before any ownership cookie exists.
const PUBLIC_ROUTES: Route[] = [
  { name: "lp", path: "/" },
  { name: "lp-en", path: "/en", only: "en" },
  { name: "legal", path: "/legal", only: "ja" },
  { name: "legal-privacy", path: "/legal/privacy", only: "ja" },
  { name: "legal-terms", path: "/legal/terms", only: "ja" },
  { name: "legal-tokusho", path: "/legal/tokusho", only: "ja" },
  { name: "en-legal", path: "/en/legal", only: "en" },
  { name: "en-legal-tokusho", path: "/en/legal/tokusho", only: "en" },
  { name: "support", path: "/support", only: "ja" },
  { name: "en-support", path: "/en/support", only: "en" },
  { name: "shelf-new", path: "/shelf/new" },
  { name: "recover", path: "/recover" },
  { name: "checkout-cancel", path: "/checkout/cancel" },
  { name: "checkout-success-no-session", path: "/checkout/success" },
  { name: "library-empty", path: "/library" },
  { name: "not-found", path: "/this-page-does-not-exist", status: 404 },
  { name: "book-missing", path: `/book/${testCuid()}` },
  { name: "share-missing", path: `/share/${MISSING_UUID}`, allowConsole: /status of 404/ },
  { name: "join-missing", path: `/join/${MISSING_UUID}` },
  { name: "shelf-missing", path: `/shelf/${MISSING_UUID}` },
];

function seededRoutes(s: Seeds): Route[] {
  return [
    { name: "shelf-visitor", path: `/shelf/${s.visitor.shelfShareUuid}` },
    { name: "share-visitor", path: `/share/${s.visitor.shareUuid}` },
    { name: "join", path: `/join/${s.visitor.joinToken}` },
    { name: "join-closed", path: `/join/${s.closed.joinToken}` },
    { name: "shelf-organizer", path: `/shelf/${s.organizer.shelfShareUuid}` },
    { name: "interview-active", path: `/interview/${s.active.interviewId}` },
    { name: "interview-completed", path: `/interview/${s.preCheckout.interviewId}` },
    { name: "style-select", path: `/style-select/${s.preCheckout.interviewId}` },
    { name: "plan-select", path: `/plan-select/${s.preCheckout.interviewId}?style=watercolor` },
    { name: "generate-generating", path: `/generate/${s.generating.bookId}` },
    { name: "generate-failed", path: `/generate/${s.failed.bookId}` },
    { name: "book-failed", path: `/book/${s.failed.bookId}` },
    { name: "book-completed", path: `/book/${s.owner.bookId}` },
    { name: "book-partial", path: `/book/${s.partial.bookId}` },
    { name: "library", path: "/library" },
  ];
}

function ownershipClaims(s: Seeds): string[] {
  return [
    `/api/dev/simulate-payment?claim=${s.owner.bookId}`,
    `/api/dev/simulate-payment?claim=${s.generating.bookId}`,
    `/api/dev/simulate-payment?claim=${s.failed.bookId}`,
    `/api/dev/simulate-payment?claim=${s.partial.bookId}`,
    `/api/dev/simulate-payment?interview=${s.preCheckout.interviewId}`,
    `/api/dev/simulate-payment?interview=${s.active.interviewId}`,
    `/api/dev/simulate-payment?shelf=${s.organizer.shelfId}`,
  ];
}

interface AxeNodeDetail {
  target: string;
  /** color-contrast only: "fg on bg = ratio (size weight)". */
  contrast?: string;
}

interface RouteResult {
  route: string;
  url: string;
  status: number | null;
  metrics: UxMetrics;
  axe: Array<{
    id: string;
    impact: string | null;
    nodes: number;
    target: string;
    /** The first few failing nodes, so an audit can be acted on without re-running. */
    details: AxeNodeDetail[];
  }>;
  /** console.error and uncaught page errors — asserted to be empty. */
  errors: string[];
  /** console.warn — recorded for the audit only. */
  warnings: string[];
  failedRequests: string[];
}

async function auditRoute(
  page: Page,
  route: Route,
  shotName: string,
): Promise<RouteResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const failedRequests: string[] = [];
  const onConsole = (message: { type(): string; text(): string }) => {
    const text = message.text();
    if (CONSOLE_NOISE.test(text)) return;
    if (message.type() === "error") errors.push(text.slice(0, 300));
    if (message.type() === "warning") warnings.push(text.slice(0, 300));
  };
  const onPageError = (error: Error) => errors.push(`pageerror: ${error.message.slice(0, 300)}`);
  const onResponse = (response: { status(): number; url(): string; request(): { resourceType(): string } }) => {
    if (response.status() >= 400 && response.request().resourceType() !== "document") {
      failedRequests.push(`${response.status()} ${response.url()}`);
    }
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);
  try {
    const response = await page.goto(route.path, { waitUntil: "load" });
    await settle(page);
    const metrics = await measureUx(page);
    const axeResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .exclude("nextjs-portal")
      .analyze();
    if (AUDIT) {
      await page.screenshot({ path: path.join(OUT_DIR, "shots", `${shotName}.png`), fullPage: true });
    }
    const status = response?.status() ?? null;
    return {
      route: route.name,
      url: page.url(),
      status,
      metrics,
      axe: axeResults.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact ?? null,
        nodes: violation.nodes.length,
        target: String(violation.nodes[0]?.target ?? ""),
        details: violation.nodes.slice(0, 60).map((node) => {
          const data = node.any.find((check) => check.id === "color-contrast")?.data as
            | { fgColor?: string; bgColor?: string; contrastRatio?: number; fontSize?: string; fontWeight?: string }
            | undefined;
          return {
            target: String(node.target),
            ...(data?.contrastRatio
              ? {
                  contrast: `${data.fgColor} on ${data.bgColor} = ${data.contrastRatio} (${data.fontSize} ${data.fontWeight})`,
                }
              : {}),
          };
        }),
      })),
      errors: errors.filter(
        (line) =>
          // A 404 document is reported again as a failed resource load.
          !(status === 404 && /status of 404/.test(line)) &&
          !(route.allowConsole && route.allowConsole.test(line))
      ),
      warnings,
      failedRequests,
    };
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
    page.off("response", onResponse);
  }
}

function assertInvariants(result: RouteResult, route: Route, label: string, locale: Locale): void {
  const where = `${route.name} [${label}]`;
  expect.soft(result.metrics.overflowPx, `${where} horizontal overflow`).toBeLessThanOrEqual(1);
  expect.soft(result.metrics.targetsUnder24, `${where} targets under 24px`).toEqual([]);
  expect
    .soft(
      result.axe.filter((v) => v.impact === "serious" || v.impact === "critical"),
      `${where} axe serious/critical`,
    )
    .toEqual([]);
  expect.soft(result.errors, `${where} console errors`).toEqual([]);
  const expectedLang = route.path.startsWith("/en") ? "en" : locale;
  expect.soft(result.metrics.lang, `${where} <html lang>`).toBe(expectedLang);
  if (route.status) {
    expect.soft(result.status, `${where} status`).toBe(route.status);
  }
}

async function newContext(
  browser: import("@playwright/test").Browser,
  viewport: ViewportName,
  locale: Locale,
): Promise<BrowserContext> {
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  const context = await browser.newContext({
    ...VIEWPORTS[viewport],
    baseURL,
    locale: locale === "ja" ? "ja-JP" : "en-US",
    timezoneId: "Asia/Tokyo",
  });
  if (locale === "en") {
    await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL }]);
  }
  return context;
}

test.use({
  // headless chromium needs SwiftShader to expose WebGL (same as shelf-3d.spec).
  launchOptions: { args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] },
});
test.describe.configure({ mode: "serial", timeout: 900_000 });

test.describe("UX sweep (local D1)", () => {
  test.skip(
    !isLocalApp() || !isLocalD1Available(),
    "needs the local dev server bound to local D1",
  );

  let seeds: Seeds;

  test.beforeAll(() => {
    seeds = {
      visitor: seedShelfWithBook({ title: "体育館の夕暮れ", authorName: "山田 花子" }),
      owner: seedShelfWithBook({ title: "アルバムの約束", authorName: "佐藤 一郎", onShelf: false }),
      organizer: seedShelfWithBook({ authorName: "幹事 さくら" }),
      preCheckout: seedShelfWithBook({ includeBook: false, answeredTurns: 5, authorName: "決済前 まえだ" }),
      active: seedShelfWithBook({ includeBook: false, answeredTurns: 1, authorName: "回答中 なかむら" }),
      generating: seedShelfWithBook({ status: "generating", onShelf: false, publicShare: false }),
      failed: seedShelfWithBook({ status: "failed", onShelf: false, publicShare: false }),
      partial: seedShelfWithBook({ status: "partial", onShelf: false, publicShare: false }),
      closed: seedShelfWithBook({ includeBook: false, answerDeadline: "2026-10-01" }),
    };
    executeLocalD1(
      `UPDATE Interview SET status = 'active' WHERE id = ${sqlText(seeds.active.interviewId)}`,
    );
    if (AUDIT) fs.mkdirSync(path.join(OUT_DIR, "shots"), { recursive: true });
  });

  test.afterAll(() => {
    for (const seeded of Object.values(seeds ?? {})) seeded.cleanup();
  });

  for (const viewport of Object.keys(VIEWPORTS) as ViewportName[]) {
    for (const locale of ["ja", "en"] as const) {
      test(`${viewport} / ${locale}`, async ({ browser }) => {
        const label = `${viewport}-${locale}`;
        const context = await newContext(browser, viewport, locale);
        const page = await context.newPage();
        const results: RouteResult[] = [];
        const visit = async (route: Route) => {
          if (route.only && route.only !== locale) return;
          const result = await auditRoute(page, route, `${route.name}-${label}`);
          results.push(result);
          if (!AUDIT) assertInvariants(result, route, label, locale);
        };

        try {
          for (const route of PUBLIC_ROUTES) await visit(route);
          // Ownership cookies are set on the context without rendering the
          // redirect targets.
          for (const claim of ownershipClaims(seeds)) {
            await context.request.get(claim, { maxRedirects: 0 });
          }
          for (const route of seededRoutes(seeds)) await visit(route);
        } finally {
          if (AUDIT) {
            fs.writeFileSync(path.join(OUT_DIR, `${label}.json`), JSON.stringify(results, null, 2));
          }
          await context.close();
        }
      });
    }
  }
});
