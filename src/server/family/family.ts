import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { FAMILY_INVITE_DAYS, FAMILY_INVITES_PER_DAY, FAMILY_LEVELS, FAMILY_RELATIONS, MAX_FAMILY_PEOPLE, MIN_AGE_TO_INVITE, type FamilyLevel, type FamilyRelation } from "@/config/family";
import { appointmentStatusLabels, type AppointmentStatus } from "@/config/booking";
import { departmentsBySlug } from "@/config/departments";
import { patientCanChange } from "@/lib/booking/slots";
import { accessState, ageOn, childAccessEnds, maskEmail } from "@/lib/family/rules";
import { audit } from "../audit";
import { getDb } from "../db";
import { familyAccepted, familyEnded, familyInvite } from "../emails";
import { serverEnv } from "../env";
import { hospitalTime } from "../hospital-time";
import { sendEmail } from "../mail";

const DAY_MS = 24 * 60 * 60 * 1000;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
export const familyUrl = (path = "") => `${serverEnv.NEXT_PUBLIC_SITE_URL}/dashboard/family${path}`;

/** An access that works right now: accepted, not ended, and not past a child's 16th birthday. */
const activeWhere = (now = new Date()) => ({ acceptedAt: { not: null }, endedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] });

/** The access `userId` has to `patientId` right now, or null. */
export async function activeAccess(userId: string, patientId: string) {
  return getDb().familyAccess.findFirst({ where: { userId, patientId, ...activeWhere() }, select: { id: true, level: true, patientId: true } });
}

/** One access of this person by its id, if it works right now, with who the patient is. */
export async function myAccess(userId: string, accessId: string) {
  return getDb().familyAccess.findFirst({
    where: { id: accessId, userId, ...activeWhere() },
    select: {
      id: true,
      level: true,
      relation: true,
      endsAt: true,
      patientId: true,
      patient: { select: { givenName: true, familyName: true, birthDate: true, userId: true } },
    },
  });
}

export type HeldAccess = { id: string; name: string; level: FamilyLevel; relation: string; endsOn: string | null };

/** The records this person can see for others. */
export async function listHeld(userId: string): Promise<HeldAccess[]> {
  const rows = await getDb().familyAccess.findMany({
    where: { userId, ...activeWhere() },
    select: { id: true, level: true, relation: true, endsAt: true, patient: { select: { givenName: true, familyName: true } } },
    orderBy: { acceptedAt: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    name: `${r.patient.givenName} ${r.patient.familyName}`,
    level: r.level as FamilyLevel,
    relation: FAMILY_RELATIONS[r.relation as FamilyRelation] ?? r.relation,
    endsOn: r.endsAt ? hospitalTime(r.endsAt).replace(/ at .*$/, "") : null,
  }));
}

export type GrantedAccess = {
  id: string;
  who: string;
  relation: string;
  level: FamilyLevel;
  state: "invited" | "invite_expired" | "active";
  by: "patient" | "reception";
  since: string;
  endsOn: string | null;
  lastOpened: string | null;
};

/** Who can see this record (and waiting invites). Ended ones are left out. */
export async function listGranted(patientId: string): Promise<GrantedAccess[]> {
  const db = getDb();
  const now = new Date();
  const rows = await db.familyAccess.findMany({
    where: { patientId, endedAt: null },
    select: { id: true, level: true, relation: true, grantedBy: true, inviteEmail: true, inviteExpiresAt: true, acceptedAt: true, endsAt: true, endedAt: true, createdAt: true, user: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  // When each family member last opened the record (newest first, so the first one counts).
  const opened = rows.length
    ? await db.auditEvent.findMany({ where: { action: "family.record_viewed", targetId: patientId }, select: { at: true, details: true }, orderBy: { at: "desc" }, take: 500 })
    : [];
  const lastOpened = new Map<string, Date>();
  for (const o of opened) {
    const id = (o.details as { accessId?: string } | null)?.accessId;
    if (id && !lastOpened.has(id)) lastOpened.set(id, o.at);
  }
  return rows.flatMap((r) => {
    const state = accessState(r, now);
    if (state === "ended") return [];
    const seen = lastOpened.get(r.id);
    return [
      {
        id: r.id,
        who: r.user?.name ?? maskEmail(r.inviteEmail),
        relation: FAMILY_RELATIONS[r.relation as FamilyRelation] ?? r.relation,
        level: r.level as FamilyLevel,
        state,
        by: r.grantedBy as "patient" | "reception",
        since: hospitalTime(r.acceptedAt ?? r.createdAt).replace(/ at .*$/, ""),
        endsOn: r.endsAt ? hospitalTime(r.endsAt).replace(/ at .*$/, "") : null,
        lastOpened: seen ? hospitalTime(seen) : null,
      },
    ];
  });
}

/* ------------------------------------------------------------------ giving access */

export type FamilyError =
  | "NO_RECORD"
  | "TOO_YOUNG"
  | "OWN_EMAIL"
  | "ALREADY"
  | "TOO_MANY_PEOPLE"
  | "TOO_MANY_INVITES"
  | "NOT_FOUND"
  | "INVITE_EXPIRED"
  | "WRONG_ACCOUNT"
  | "EMAIL_NOT_CONFIRMED"
  | "OWN_RECORD"
  | "NOT_PATIENT_ACCOUNT";

type GrantInput = { email: string; relation: FamilyRelation; level: FamilyLevel };

async function createInvite(
  patientId: string,
  input: GrantInput & { proof?: string; endsAt?: Date | null },
  by: { kind: "patient" | "reception"; userId: string; inviterName: string | null },
): Promise<{ ok: true; id: string } | { ok: false; error: FamilyError }> {
  const db = getDb();
  const now = new Date();
  const open = await db.familyAccess.findMany({ where: { patientId, endedAt: null }, select: { inviteEmail: true, acceptedAt: true, inviteExpiresAt: true, endsAt: true, endedAt: true } });
  const current = open.filter((a) => {
    const state = accessState(a, now);
    return state === "active" || state === "invited";
  });
  if (current.some((a) => a.inviteEmail === input.email)) return { ok: false, error: "ALREADY" };
  if (current.length >= MAX_FAMILY_PEOPLE) return { ok: false, error: "TOO_MANY_PEOPLE" };

  const token = randomBytes(32).toString("base64url");
  const access = await db.familyAccess.create({
    data: {
      patientId,
      level: input.level,
      relation: input.relation,
      grantedBy: by.kind,
      grantedById: by.userId,
      proof: input.proof ?? null,
      inviteEmail: input.email,
      tokenHash: hash(token),
      inviteExpiresAt: new Date(now.getTime() + FAMILY_INVITE_DAYS * DAY_MS),
      endsAt: input.endsAt ?? null,
    },
    select: { id: true },
  });
  await audit({
    action: "family.invited",
    actorId: by.userId,
    actorRole: by.kind,
    targetType: "patient",
    targetId: patientId,
    details: { accessId: access.id, level: input.level, relation: input.relation, ...(input.proof ? { proof: input.proof } : {}) },
  });
  await sendEmail(input.email, familyInvite(by.inviterName, familyUrl(`/accept?token=${token}`), FAMILY_INVITE_DAYS)).catch(() => {});
  return { ok: true, id: access.id };
}

/** A patient (16 or older) invites someone to their own record. */
export async function inviteFamily(patient: { userId: string; name: string; email: string }, input: GrantInput) {
  const db = getDb();
  const record = await db.patient.findUnique({ where: { userId: patient.userId }, select: { id: true, birthDate: true } });
  if (!record) return { ok: false as const, error: "NO_RECORD" as const };
  if (ageOn(record.birthDate) < MIN_AGE_TO_INVITE) return { ok: false as const, error: "TOO_YOUNG" as const };
  if (input.email === patient.email.toLowerCase()) return { ok: false as const, error: "OWN_EMAIL" as const };
  const today = await db.familyAccess.count({ where: { grantedById: patient.userId, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
  if (today >= FAMILY_INVITES_PER_DAY) return { ok: false as const, error: "TOO_MANY_INVITES" as const };
  return createInvite(record.id, input, { kind: "patient", userId: patient.userId, inviterName: patient.name });
}

/**
 * Reception gives access after checking the family member's ID and the proof of the relationship.
 * For a child under 16 it ends by itself on the 16th birthday.
 */
export async function grantByReception(staffId: string, patientId: string, input: GrantInput & { proof: string }) {
  const record = await getDb().patient.findUnique({ where: { id: patientId }, select: { id: true, birthDate: true } });
  if (!record) return { ok: false as const, error: "NOT_FOUND" as const };
  const child = ageOn(record.birthDate) < MIN_AGE_TO_INVITE;
  return createInvite(record.id, { ...input, endsAt: child ? childAccessEnds(record.birthDate) : null }, { kind: "reception", userId: staffId, inviterName: null });
}

/** What the accept page shows before the person accepts. */
export async function findInvite(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const invite = await getDb().familyAccess.findUnique({
    where: { tokenHash: hash(token) },
    select: { id: true, level: true, relation: true, inviteEmail: true, inviteExpiresAt: true, acceptedAt: true, endsAt: true, endedAt: true, grantedBy: true, patient: { select: { givenName: true, familyName: true, userId: true } } },
  });
  if (!invite || accessState(invite) !== "invited") return null;
  return invite;
}

/** The invited person accepts, signed in with the invited email address (confirmed). */
export async function acceptInvite(user: { id: string; email: string; emailVerified: boolean; roles: string[] }, token: string): Promise<{ ok: true; id: string } | { ok: false; error: FamilyError }> {
  const invite = await findInvite(token);
  if (!invite) return { ok: false, error: "INVITE_EXPIRED" };
  if (invite.inviteEmail !== user.email.toLowerCase()) return { ok: false, error: "WRONG_ACCOUNT" };
  if (!user.emailVerified) return { ok: false, error: "EMAIL_NOT_CONFIRMED" };
  if (!user.roles.includes("patient")) return { ok: false, error: "NOT_PATIENT_ACCOUNT" };
  if (invite.patient.userId === user.id) return { ok: false, error: "OWN_RECORD" };
  const db = getDb();
  const { count } = await db.familyAccess.updateMany({
    where: { id: invite.id, acceptedAt: null, endedAt: null, tokenHash: { not: null } },
    data: { userId: user.id, acceptedAt: new Date(), tokenHash: null },
  });
  if (count !== 1) return { ok: false, error: "INVITE_EXPIRED" };
  const access = await db.familyAccess.findUniqueOrThrow({ where: { id: invite.id }, select: { patientId: true } });
  await audit({ action: "family.accepted", actorId: user.id, actorRole: "family", targetType: "patient", targetId: access.patientId, details: { accessId: invite.id } });
  if (invite.grantedBy === "patient" && invite.patient.userId) {
    const owner = await db.user.findUnique({ where: { id: invite.patient.userId }, select: { name: true, email: true } });
    if (owner) await sendEmail(owner.email, familyAccepted(owner.name, familyUrl())).catch(() => {});
  }
  return { ok: true, id: invite.id };
}

/**
 * Ends an access or cancels an invite. Allowed for the patient (their own record), reception
 * (any record) and the family member (their own access).
 */
export async function endAccess(by: { kind: "patient" | "reception" | "family_member"; userId: string }, accessId: string): Promise<{ ok: true; patientId: string } | { ok: false; error: FamilyError }> {
  const db = getDb();
  const access = await db.familyAccess.findFirst({
    where: { id: accessId, endedAt: null },
    select: { id: true, patientId: true, userId: true, patient: { select: { userId: true } }, user: { select: { name: true, email: true } } },
  });
  const allowed =
    access &&
    (by.kind === "reception" || (by.kind === "patient" && access.patient.userId === by.userId) || (by.kind === "family_member" && access.userId === by.userId));
  if (!access || !allowed) return { ok: false, error: "NOT_FOUND" };
  const { count } = await db.familyAccess.updateMany({ where: { id: access.id, endedAt: null }, data: { endedAt: new Date(), endedBy: by.kind, endedById: by.userId, tokenHash: null } });
  if (count !== 1) return { ok: false, error: "NOT_FOUND" };
  await audit({ action: "family.ended", actorId: by.userId, actorRole: by.kind, targetType: "patient", targetId: access.patientId, details: { accessId: access.id, by: by.kind } });
  if (by.kind !== "family_member" && access.user) await sendEmail(access.user.email, familyEnded(access.user.name)).catch(() => {});
  return { ok: true, patientId: access.patientId };
}

/** Labels for screens. */
export const levelLabel = (level: string) => FAMILY_LEVELS[level as FamilyLevel]?.label ?? level;

export type FamilyVisit = { id: string; when: string; doctor: string; department: string; status: string; canCancel: boolean; upcoming: boolean };

/** The person's visits: booked on their record, or with their own account. Newest first, upcoming on top. */
export async function familyVisits(patientId: string, ownerUserId: string | null): Promise<FamilyVisit[]> {
  const now = new Date();
  const rows = await getDb().appointment.findMany({
    where: { OR: [{ patientId }, ...(ownerUserId ? [{ userId: ownerUserId }] : [])], startsAt: { gte: new Date(now.getTime() - 365 * DAY_MS) } },
    select: { id: true, startsAt: true, status: true, department: true, cancelledBy: true, doctor: { select: { name: true, doctorProfile: { select: { displayName: true } } } } },
    orderBy: { startsAt: "desc" },
    take: 50,
  });
  return rows.map((v) => ({
    id: v.id,
    when: hospitalTime(v.startsAt),
    doctor: v.doctor.doctorProfile?.displayName ?? v.doctor.name,
    department: departmentsBySlug[v.department]?.name ?? v.department,
    status: appointmentStatusLabels[v.status as AppointmentStatus] ?? v.status,
    canCancel: v.status === "booked" && patientCanChange(v.startsAt, now),
    upcoming: v.startsAt > now && v.status === "booked",
  }));
}

/** Logs that a family member opened the person's page. Shown to the patient as "last opened". */
export async function logFamilyView(userId: string, access: { id: string; patientId: string }) {
  await audit({ action: "family.record_viewed", actorId: userId, actorRole: "family", targetType: "patient", targetId: access.patientId, details: { accessId: access.id } });
}
