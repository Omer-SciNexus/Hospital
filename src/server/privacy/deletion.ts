import "server-only";
import { ACCOUNT_DELETION_DAYS } from "@/config/profile";
import { isStaff } from "@/config/roles";
import { audit } from "../audit";
import { getDb } from "../db";
import { accountDeleted, deletionCancelled, deletionScheduled } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { clearWrongPasswords } from "../security/sign-in-guard";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A date as the person reads it in an email, for example "14 December 2026". */
function emailDate(date: Date) {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(date);
}

/**
 * Closes a patient's online account now and deletes it for good after
 * ACCOUNT_DELETION_DAYS. Signs them out everywhere. The hospital record stays.
 */
export async function scheduleDeletion(user: { id: string; name: string; email: string }) {
  const db = getDb();
  const now = new Date();
  const deleteAfter = new Date(now.getTime() + ACCOUNT_DELETION_DAYS * DAY_MS);
  await db.user.update({ where: { id: user.id }, data: { deletionRequestedAt: now, deleteAfter } });
  const { count } = await db.session.deleteMany({ where: { userId: user.id } });
  await audit({ action: "account.deletion_requested", actorId: user.id, targetType: "user", targetId: user.id, details: { days: ACCOUNT_DELETION_DAYS, sessions: count } });
  await sendEmail(user.email, deletionScheduled(user.name, emailDate(deleteAfter), `${serverEnv.NEXT_PUBLIC_SITE_URL}/sign-in`)).catch(() => {});
  return deleteAfter;
}

/** Called on every finished sign-in: signing in during the waiting time keeps the account. */
export async function cancelDeletionOnSignIn(userId: string) {
  const db = getDb();
  const { count } = await db.user.updateMany({ where: { id: userId, deletionRequestedAt: { not: null } }, data: { deletionRequestedAt: null, deleteAfter: null } });
  if (count === 0) return false;
  await audit({ action: "account.deletion_cancelled", actorId: userId, targetType: "user", targetId: userId });
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
  if (user) void sendEmail(user.email, deletionCancelled(user.name)).catch(() => {});
  return true;
}

/**
 * Deletes the accounts whose waiting time is over: the login, sessions, devices and
 * contact details go; upcoming visits are cancelled; the hospital record is unlinked and kept. Audit rows stay
 * (they hold ids only). Safe to run on several servers at once.
 */
export async function purgeDueAccounts(now = new Date()) {
  const db = getDb();
  const due = await db.user.findMany({ where: { deleteAfter: { lte: now } }, select: { id: true, name: true, email: true, roles: true }, take: 100 });
  let deleted = 0;
  for (const user of due) {
    // Staff accounts are switched off by an admin, never deleted this way.
    if (isStaff(user.roles)) continue;
    const patientId = await db.$transaction(async (tx) => {
      const patient = await tx.patient.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (patient) await tx.patient.update({ where: { id: patient.id }, data: { userId: null, linkedAt: null } });
      // Upcoming visits are cancelled, so the times are free again. Visits without a hospital
      // record go with the account; the others stay with the record (their account link is cleared).
      await tx.appointment.updateMany({ where: { userId: user.id, status: "booked", startsAt: { gt: now } }, data: { status: "cancelled", cancelledAt: now, cancelledBy: "account_deleted" } });
      await tx.appointment.deleteMany({ where: { userId: user.id, patientId: null } });
      await tx.verification.deleteMany({ where: { value: user.id } });
      // Family access: what this person could see for others ends. Access they gave to their own
      // record ends too; access reception set up (for example a parent's) stays with the record.
      const ended = { endedAt: now, endedBy: "account_deleted", tokenHash: null };
      await tx.familyAccess.updateMany({ where: { userId: user.id, endedAt: null }, data: ended });
      if (patient) await tx.familyAccess.updateMany({ where: { patientId: patient.id, grantedBy: "patient", endedAt: null }, data: ended });
      const { count } = await tx.user.deleteMany({ where: { id: user.id, deleteAfter: { lte: now } } });
      if (count !== 1) throw new Error("NOT_DUE");
      return patient?.id ?? null;
    }).catch((error: unknown) => {
      if (error instanceof Error && error.message === "NOT_DUE") return undefined;
      throw error;
    });
    if (patientId === undefined) continue;
    deleted += 1;
    await clearWrongPasswords(user.email);
    await audit({ action: "account.deleted", targetType: "user", targetId: user.id, details: { patientUnlinked: !!patientId } });
    if (patientId) await audit({ action: "patient.account_unlinked", targetType: "patient", targetId: patientId, details: { userId: user.id, reason: "account_deleted" } });
    await sendEmail(user.email, accountDeleted(user.name)).catch(() => {});
  }
  return deleted;
}
