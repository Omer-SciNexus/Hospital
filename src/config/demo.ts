/**
 * Demo switch.
 *
 * On (the default): the old demo works as before. Anyone can pick a role, and
 * sample data is saved only in the visitor's browser.
 *
 * Off (`NEXT_PUBLIC_DEMO_MODE=false`): the fake sign-in and the demo dashboard
 * are closed. Screens come back one by one as each part gets a real backend.
 *
 * The value is fixed when the app is built, so changing it needs a new build.
 */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

/**
 * Test version (`NEXT_PUBLIC_TEST_VERSION=true`, real mode only): a banner on every page
 * asks people not to enter real health information. Use it on free hosting and for any
 * trial before the hospital's lawyer or DPO approves real patient data. Fixed at build time.
 */
export const TEST_VERSION = !DEMO_MODE && process.env.NEXT_PUBLIC_TEST_VERSION === "true";

/** One short line about what kind of app this is, for footers and side panels. */
export const APP_NOTICE = DEMO_MODE
  ? "Demo app: no real accounts or health data."
  : TEST_VERSION
    ? "Test version: please don't enter real health information."
    : null;
