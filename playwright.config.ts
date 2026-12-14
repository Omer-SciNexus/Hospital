import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./e2e/support/env";

/**
 * Browser tests of the real mode (accounts, records, booking). They need:
 *   - the database and the mail catcher:   npm run services:up
 *   - a real-mode build:                   npm run e2e:build
 * Then `npm run e2e` starts the app on port 3131 (or uses one already running there).
 *
 * The tests write to the database in .env, so use a local one, never a live one.
 */
const port = new URL(BASE_URL).port || "3131";

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  // Each file is one long story (sign up, book, cancel …) and shares the database, so one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // One retry on GitHub; the report marks such tests "flaky". (Forms that open another page after
  // a server action use a full page load, see src/lib/open-page.ts: the router step sometimes hung.)
  retries: process.env.CI ? 1 : 0,
  timeout: 4 * 60_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }], ["github"]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    viewport: { width: 1280, height: 900 },
    actionTimeout: 30_000,
    navigationTimeout: 90_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // E2E_CHROME_PATH=<path to chrome> uses a Chrome installed on the computer instead of the downloaded test browser.
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 }, launchOptions: { executablePath: process.env.E2E_CHROME_PATH || undefined } },
    },
  ],
  webServer: {
    command: `npx next start -p ${port}`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
