/**
 * Runs once when the server starts. Checking the settings here means a server in
 * real mode without a database fails at start, not on a patient's first request.
 * In real mode it also starts the hourly clean-up (account deletions, expired sessions),
 * unless a scheduler does it (CRON_SECRET is set).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./server/env");
    const { DEMO_MODE } = await import("./config/demo");
    // With CRON_SECRET set, a scheduler calls /api/cron/housekeeping instead (needed on
    // serverless hosts like Vercel, where a timer inside the app does not keep running).
    if (!DEMO_MODE && !process.env.CRON_SECRET && process.env.NEXT_PHASE !== "phase-production-build") {
      const { startHousekeeping } = await import("./server/privacy/housekeeping");
      startHousekeeping();
    }
  }
}
