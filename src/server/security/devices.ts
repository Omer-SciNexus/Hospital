import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { DEVICE_COOKIE_DAYS } from "@/config/sign-in";
import { describeDevice } from "@/lib/device";
import { getDb } from "../db";
import { serverEnv } from "../env";

const DAY_MS = 24 * 60 * 60 * 1000;
const COOKIE_VALUE = /^[A-Za-z0-9_-]{43}$/;

function deviceHash(value: string) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET must be set.");
  return createHmac("sha256", secret).update(`device:${value}`).digest("hex");
}

export interface DeviceCheck {
  /** The value to keep in the device cookie (new when the browser had none). */
  cookieValue: string;
  /** For example "Chrome on Windows". */
  label: string;
  /** True when this browser is new for this person and they have used another one before. */
  alert: boolean;
}

/**
 * Called after every finished sign-in. Remembers this browser for this person.
 * The very first browser (right after sign-up) never sends an alert.
 */
export async function checkDevice(userId: string, cookieValue: string | null, userAgent: string | null): Promise<DeviceCheck> {
  const db = getDb();
  const value = cookieValue && COOKIE_VALUE.test(cookieValue) ? cookieValue : randomBytes(32).toString("base64url");
  const hash = deviceHash(value);
  const label = describeDevice(userAgent);
  const now = new Date();

  // Forget browsers not used for longer than the cookie can live.
  await db.knownDevice.deleteMany({ where: { userId, lastSeenAt: { lt: new Date(now.getTime() - DEVICE_COOKIE_DAYS * DAY_MS) } } });

  const seen = await db.knownDevice.updateMany({ where: { userId, deviceHash: hash }, data: { lastSeenAt: now, label } });
  if (seen.count > 0) return { cookieValue: value, label, alert: false };

  const others = await db.knownDevice.count({ where: { userId } });
  await db.knownDevice.upsert({
    where: { userId_deviceHash: { userId, deviceHash: hash } },
    create: { userId, deviceHash: hash, label },
    update: { lastSeenAt: now, label },
  });
  return { cookieValue: value, label, alert: others > 0 };
}
