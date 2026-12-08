import { createHmac } from "node:crypto";

/** Acts as the authenticator app on the phone (RFC 6238, 30-second steps, 6 digits). */

function base32(s: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export const currentStep = () => Math.floor(Date.now() / 30_000);

export function totp(secret: string, step = currentStep()) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", base32(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}

const usedSteps = new Map<string, number>();

/**
 * A code that was not used before. A code works only once, so when this secret's code for
 * the current 30 seconds was already used, it waits for the next one.
 */
export async function freshCode(secret: string) {
  let step = currentStep();
  if (usedSteps.get(secret) === step) {
    await new Promise((r) => setTimeout(r, (step + 1) * 30_000 - Date.now() + 500));
    step = currentStep();
  }
  usedSteps.set(secret, step);
  return totp(secret, step);
}
