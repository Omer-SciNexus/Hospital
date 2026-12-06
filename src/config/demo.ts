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
