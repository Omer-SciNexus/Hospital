import "server-only";
import { getDb } from "./db";

export interface AuditInput {
  /** Dotted name, for example "auth.sign_in". */
  action: string;
  actorId?: string | null;
  actorRole?: string | null;
  targetType?: string;
  targetId?: string;
  /** Ids, reasons and outcomes only. Never medical details, passwords or tokens. */
  details?: Record<string, string | number | boolean | null>;
  ip?: string | null;
}

/**
 * Adds one row to the audit trail. A failed write is logged but never breaks the
 * action itself; the log line has no personal data.
 */
export async function audit(event: AuditInput) {
  try {
    await getDb().auditEvent.create({ data: { ...event, details: event.details ?? undefined } });
  } catch (error) {
    console.error(`Audit write failed for ${event.action}:`, error instanceof Error ? error.name : "unknown");
  }
}
