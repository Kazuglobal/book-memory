import { defineConfig, devices } from "@playwright/test";

// Audit Phase 4: E2E for the share critical path. See e2e/share.spec.ts.
// In CI this starts its own `npm run dev` on port 3000. Locally, if port 3000
// is occupied, start the app on another port and point the run at it:
//   npx next dev --webpack -p 3100
//   E2E_BASE_URL=http://localhost:3100 npm run test:e2e
// DB-backed specs seed rows into local D1 (e2e/support/localD1.ts) and skip
// themselves only when the app is not a local dev server or local D1 is
// unavailable. Run them serially: --workers=1 (a cold dev server compiles each
// route on first visit and parallel workers time out waiting for it).
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
