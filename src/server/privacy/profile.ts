import "server-only";
import { ACCESS_LOG_MONTHS } from "@/config/profile";
import { emptyContactDetails, type ContactDetailsValues } from "@/lib/contact-details";
import { getDb } from "../db";
import { ACCESS_LOG_ACTIONS, buildAccessLog } from "./access-log-rules";

type ContactRow = { [K in keyof ContactDetailsValues]: string | null };

/** A database row as form values ("" for anything not given), or null when there is nothing. */
export function contactValues(row: ContactRow | null | undefined): ContactDetailsValues | null {
  if (!row) return null;
  const values = { ...emptyContactDetails };
  for (const key of Object.keys(values) as (keyof ContactDetailsValues)[]) {
    (values as Record<string, string>)[key] = row[key] ?? "";
  }
  return Object.values(values).some(Boolean) ? values : null;
}

/** The person's contact details, with "" for anything not given. */
export async function getContactDetails(userId: string): Promise<ContactDetailsValues> {
  const row = await getDb().contactDetails.findUnique({ where: { userId } });
  return contactValues(row) ?? { ...emptyContactDetails };
}

/** "" becomes null in the database, so empty fields stay empty. */
export function toContactRow(values: ContactDetailsValues) {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === "" ? null : v])) as ContactRow;
}

/** Who opened this patient's record: role + department, never names. Newest first. */
export async function listRecordAccess(patientId: string) {
  const since = new Date();
  since.setMonth(since.getMonth() - ACCESS_LOG_MONTHS);
  const events = await getDb().auditEvent.findMany({
    where: { targetType: "patient", targetId: patientId, action: { in: [...ACCESS_LOG_ACTIONS] }, at: { gte: since } },
    select: { at: true, actorId: true, actorRole: true, action: true, details: true },
    orderBy: { at: "desc" },
    take: 2000,
  });
  return buildAccessLog(events);
}
