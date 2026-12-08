import "server-only";
import { createHash } from "node:crypto";

/** How long we wait for the leaked-password service before giving up. */
export const LEAK_CHECK_TIMEOUT_MS = 8000;

/** The leaked-password service did not answer in time (or not at all). */
export class LeakCheckUnavailable extends Error {
  override name = "LeakCheckUnavailable";
}

/**
 * True when the password is in the "Have I Been Pwned" list of leaked passwords.
 * Only the first 5 characters of the password's SHA-1 hash leave the server, and the
 * answer is padded, so the service can't tell which password was checked.
 *
 * Call it before any database transaction: a slow answer must never hold one open.
 * Throws LeakCheckUnavailable after LEAK_CHECK_TIMEOUT_MS.
 */
export async function isPasswordLeaked(password: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  let body: string;
  try {
    const res = await fetcher(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "Aurelia-Hospital-password-check" },
      signal: AbortSignal.timeout(LEAK_CHECK_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    body = await res.text();
  } catch {
    throw new LeakCheckUnavailable();
  }
  for (const line of body.split(/\r?\n/)) {
    const [hashSuffix, times] = line.trim().split(":");
    // Padding lines have a count of 0.
    if (hashSuffix?.toUpperCase() === suffix) return Number(times) > 0;
  }
  return false;
}
