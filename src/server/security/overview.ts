import "server-only";
import { SIGN_IN_HISTORY_DAYS, SIGN_IN_HISTORY_ROWS } from "@/config/sign-in";
import { describeDevice } from "@/lib/device";
import { getDb } from "../db";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ActiveSession {
  /** The session id. Never the token. */
  id: string;
  device: string;
  ip: string | null;
  signedInAt: string;
  current: boolean;
}

/** The browsers where this person is signed in now. */
export async function listActiveSessions(userId: string, currentSessionId: string): Promise<ActiveSession[]> {
  const rows = await getDb().session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    select: { id: true, createdAt: true, ipAddress: true, userAgent: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const sessions = rows.map((r) => ({
    id: r.id,
    device: describeDevice(r.userAgent),
    ip: r.ipAddress,
    signedInAt: r.createdAt.toISOString(),
    current: r.id === currentSessionId,
  }));
  // This browser first.
  return sessions.sort((a, b) => Number(b.current) - Number(a.current));
}

export type SignInEventKind = "signed_in" | "wrong_password" | "paused";

export interface SignInEvent {
  id: string;
  at: string;
  kind: SignInEventKind;
  device: string | null;
  newDevice: boolean;
  ip: string | null;
}

const KINDS: Record<string, SignInEventKind> = {
  "auth.sign_in": "signed_in",
  "auth.sign_in_failed": "wrong_password",
  "auth.sign_in_paused": "paused",
};

/** Recent sign-ins and wrong passwords for this account, newest first. Read from the audit trail. */
export async function listSignInHistory(userId: string): Promise<SignInEvent[]> {
  const rows = await getDb().auditEvent.findMany({
    where: {
      at: { gte: new Date(Date.now() - SIGN_IN_HISTORY_DAYS * DAY_MS) },
      OR: [
        { actorId: userId, action: "auth.sign_in" },
        { targetType: "user", targetId: userId, action: { in: ["auth.sign_in_failed", "auth.sign_in_paused"] } },
      ],
    },
    select: { id: true, at: true, action: true, details: true, ip: true },
    orderBy: { at: "desc" },
    take: SIGN_IN_HISTORY_ROWS,
  });
  return rows.map((r) => {
    const details = (r.details ?? {}) as { device?: unknown; newDevice?: unknown };
    return {
      id: r.id,
      at: r.at.toISOString(),
      kind: KINDS[r.action] ?? "signed_in",
      device: typeof details.device === "string" ? details.device : null,
      newDevice: details.newDevice === true,
      ip: r.ip,
    };
  });
}
