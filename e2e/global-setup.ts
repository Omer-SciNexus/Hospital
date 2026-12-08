import { closeDb, resetRequestLimits, value } from "./support/db";
import { BASE_URL, DATABASE_URL, MAIL_URL } from "./support/env";

/** Stops early, with a clear message, when something the tests need is missing. */
export default async function globalSetup() {
  if (!DATABASE_URL) throw new Error("DATABASE_URL is not set (see .env.example).");
  const host = new URL(DATABASE_URL).hostname;
  if (!["127.0.0.1", "localhost", "::1", "db", "postgres"].includes(host) && process.env.E2E_ALLOW_REMOTE_DB !== "1") {
    throw new Error(`The browser tests write test accounts into the database at "${host}". Use a local database (or set E2E_ALLOW_REMOTE_DB=1 for a throw-away one).`);
  }

  const health = await fetch(`${BASE_URL}/api/health`).then((r) => r.json() as Promise<{ demoMode: boolean; database: string }>);
  if (health.demoMode) throw new Error(`The app at ${BASE_URL} runs in demo mode. Build it with "npm run e2e:build" first.`);
  if (health.database !== "ok") throw new Error(`The app at ${BASE_URL} can't reach its database.`);

  await fetch(`${MAIL_URL}/api/v1/info`).catch(() => {
    throw new Error(`The mail catcher is not running at ${MAIL_URL}. Start it with "npm run services:up".`);
  });

  // The doctor and admin screens need the booking tables, so the migrations must have run.
  if (!(await value(`select to_regclass('public.appointments')::text`))) throw new Error('The database has no tables yet. Run "npm run db:deploy".');
  await resetRequestLimits();
  await closeDb();
}
