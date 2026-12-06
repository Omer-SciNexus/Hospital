/**
 * Runs once when the server starts. Checking the settings here means a server in
 * real mode without a database fails at start, not on a patient's first request.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./server/env");
  }
}
