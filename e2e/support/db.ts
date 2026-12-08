import { Pool } from "pg";
import { DATABASE_URL } from "./env";

let pool: Pool | undefined;

function db() {
  pool ??= new Pool({ connectionString: DATABASE_URL, max: 2 });
  return pool;
}

/** Runs one query and returns the rows. Always pass values as $1, $2 … never inside the text. */
export async function rows<T = Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db().query(text, values)).rows as T[];
}

/** The first column of the first row as text ("" when there is no row or it is null). */
export async function value(text: string, values: unknown[] = []) {
  const [row] = await rows(text, values);
  const first = row ? Object.values(row)[0] : null;
  if (first === null || first === undefined) return "";
  return first instanceof Date ? first.toISOString() : String(first);
}

export async function count(text: string, values: unknown[] = []) {
  return Number(await value(text, values));
}

export async function exec(text: string, values: unknown[] = []) {
  await db().query(text, values);
}

export const userId = (email: string) => value(`select id from users where email = $1`, [email]);

export const auditCount = (action: string, where: string, values: unknown[] = []) =>
  count(`select count(*) from audit_events where action = '${action}' and ${where}`, values);

/**
 * Forgets the per-address request limits (for example 10 sign-ins a minute). Every test
 * browser comes from the same address, so without this the suites would have to wait.
 */
export const resetRequestLimits = () => exec(`delete from rate_limits`);

export async function closeDb() {
  await pool?.end();
  pool = undefined;
}
