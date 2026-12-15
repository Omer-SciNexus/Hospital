import "server-only";
import { sendDueReminders } from "../booking/reminders";
import { getDb } from "../db";
import { labResultReady } from "../emails";
import { serverEnv } from "../env";
import { autoReleaseDue } from "../lab/lab";
import { sendEmail } from "../mail";
import { purgeDueAccounts } from "./deletion";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Regular clean-up: deletes accounts whose waiting time is over, removes
 * expired sessions, links and old wrong-password counters, sends visit reminders, and shows
 * lab results to patients that no doctor released within LAB_AUTO_RELEASE_DAYS.
 * Runs every hour inside the server (src/instrumentation.ts) or, when CRON_SECRET is set,
 * from a scheduler through POST /api/cron/housekeeping. Also: npm run data:housekeeping
 */
export async function runHousekeeping(now = new Date()) {
  const db = getDb();
  const accounts = await purgeDueAccounts(now);
  const [sessions, verifications, failures] = await Promise.all([
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.verification.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.signInFailure.deleteMany({
      where: { firstAt: { lt: new Date(now.getTime() - DAY_MS) }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    }),
  ]);
  const reminders = await sendDueReminders(now);
  const lab = await autoReleaseDue(now);
  const resultsUrl = `${serverEnv.NEXT_PUBLIC_SITE_URL}/dashboard/results`;
  for (const person of lab.tell) await sendEmail(person.email, labResultReady(person.name, resultsUrl)).catch(() => {});
  return { accounts, sessions: sessions.count, verifications: verifications.count, failures: failures.count, reminders, labResultsReleased: lab.count };
}

const state = globalThis as unknown as { housekeeping?: NodeJS.Timeout };

/** Starts the hourly clean-up once per server process. Errors are logged without personal data. */
export function startHousekeeping() {
  if (state.housekeeping) return;
  const run = () =>
    runHousekeeping().catch((error: unknown) => {
      console.error("Housekeeping failed:", error instanceof Error ? error.name : "unknown");
    });
  setTimeout(run, 60_000).unref();
  state.housekeeping = setInterval(run, HOUR_MS);
  state.housekeeping.unref();
}
