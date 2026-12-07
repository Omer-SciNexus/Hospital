import "server-only";
import { createHmac } from "node:crypto";
import { SIGN_IN_FAILURE_WINDOW_MINUTES, SIGN_IN_MAX_FAILURES, SIGN_IN_PAUSE_MINUTES } from "@/config/sign-in";
import { getDb } from "../db";
import { serverEnv } from "../env";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * The row key for one email. An HMAC, so the table holds no addresses, and the same
 * rules apply to emails with and without an account (nobody can test which exist).
 */
function emailKey(email: string) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET must be set.");
  return createHmac("sha256", secret).update(`sign-in:${email.trim().toLowerCase()}`).digest("hex");
}

/** When sign-in with this email is paused, the end of the pause; otherwise null. */
export async function signInPausedUntil(email: string): Promise<Date | null> {
  const row = await getDb().signInFailure.findUnique({ where: { key: emailKey(email) }, select: { lockedUntil: true } });
  return row?.lockedUntil && row.lockedUntil > new Date() ? row.lockedUntil : null;
}

/**
 * Counts one wrong password for this email. When it is one too many, pauses sign-in
 * and returns the end of the pause (only to the one request that started it).
 */
export async function countWrongPassword(email: string): Promise<Date | null> {
  const db = getDb();
  const key = emailKey(email);
  const now = new Date();
  const windowStart = new Date(now.getTime() - SIGN_IN_FAILURE_WINDOW_MINUTES * MINUTE_MS);

  // One statement, so parallel tries cannot slip past the count.
  const [row] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO sign_in_failures (key, count, "firstAt") VALUES (${key}, 1, ${now})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN sign_in_failures."firstAt" < ${windowStart} THEN 1 ELSE sign_in_failures.count + 1 END,
      "firstAt" = CASE WHEN sign_in_failures."firstAt" < ${windowStart} THEN ${now} ELSE sign_in_failures."firstAt" END
    RETURNING count`;

  // Now and then, forget old rows (mostly emails that do not exist).
  if (Math.random() < 0.02) {
    await db.signInFailure.deleteMany({
      where: { firstAt: { lt: new Date(now.getTime() - DAY_MS) }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    });
  }

  if (!row || row.count < SIGN_IN_MAX_FAILURES) return null;
  const pausedUntil = new Date(now.getTime() + SIGN_IN_PAUSE_MINUTES * MINUTE_MS);
  const { count } = await db.signInFailure.updateMany({
    where: { key, count: { gte: SIGN_IN_MAX_FAILURES } },
    data: { count: 0, firstAt: now, lockedUntil: pausedUntil },
  });
  return count === 1 ? pausedUntil : null;
}

/** After a right password or a password reset: forget the wrong ones and end any pause. */
export async function clearWrongPasswords(email: string) {
  await getDb().signInFailure.deleteMany({ where: { key: emailKey(email) } });
}
