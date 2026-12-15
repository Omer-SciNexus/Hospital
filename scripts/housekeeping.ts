/**
 * Runs the clean-up once: deletes accounts whose waiting time is over, removes
 * expired sessions and links, and sends visit reminders that are due. The server already does this every hour; use this
 * from a scheduler (cron) when you run several servers or want a fixed time.
 *
 *   npm run data:housekeeping
 *
 * Needs the real-mode settings in .env. Prints counts only, never personal data.
 */
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const { runHousekeeping } = await import("../src/server/privacy/housekeeping");
  const result = await runHousekeeping();
  console.log(
    `Deleted ${result.accounts} account(s), ${result.sessions} expired session(s), ${result.verifications} expired link(s), ${result.failures} old wrong-password counter(s). Sent ${result.reminders} visit reminder(s). Released ${result.labResultsReleased} lab result(s) after the waiting time.`,
  );
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("Housekeeping failed:", error instanceof Error ? error.name : "unknown");
  process.exit(1);
});
