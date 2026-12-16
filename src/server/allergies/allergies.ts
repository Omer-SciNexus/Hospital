import "server-only";
import { clinicalRoleOf } from "@/config/access";
import {
  ACTIVE_ALLERGY_STATUSES,
  ALERTS,
  ALLERGY_SEVERITIES,
  ALLERGY_STATUSES,
  allergyGroupsByCode,
  type AlertCode,
  type AllergyKind,
  type AllergySeverity,
  type AllergyStatus,
} from "@/config/allergies";
import type { Prisma } from "@/generated/prisma/client";
import { allergyLabel, type CheckedAllergy } from "@/lib/allergies/rules";
export { warningText } from "@/lib/allergies/rules";
import { audit } from "../audit";
import { getDb } from "../db";
import { hospitalTime } from "../hospital-time";
import { getPatientAccess, type Viewer } from "../patients/access";

/* ------------------------------------------------------------------ shown to people */

export interface ShownAllergy {
  id: string;
  label: string;
  kind: AllergyKind;
  groupCode: string | null;
  otherName: string;
  reaction: string;
  severity: AllergySeverity;
  severityLabel: string;
  status: AllergyStatus;
  statusLabel: string;
  added: string;
  addedBy: string;
  confirmed: string | null;
  confirmedBy: string | null;
  closed: string | null;
  closedBy: string | null;
  closeReason: string;
}

export interface ShownAlert {
  id: string;
  code: AlertCode;
  label: string;
  note: string;
  added: string;
  addedBy: string;
  ended: string | null;
  endedBy: string | null;
  endReason: string;
}

export interface AllergyOverview {
  /** Reported and confirmed ones first, then the ones not added or removed. */
  allergies: ShownAllergy[];
  /** Active alerts first, then ended ones. */
  alerts: ShownAlert[];
  /** When a doctor or nurse last went through the allergy list with the patient. */
  lastCheck: { when: string; by: string } | null;
}

const person = { select: { name: true, doctorProfile: { select: { displayName: true } } } } as const;
type Person = { name: string; doctorProfile: { displayName: string } | null } | null;
const nameOf = (p: Person) => (p ? (p.doctorProfile?.displayName ?? p.name) : "a former staff member");
const ROLE_WORD: Record<string, string> = { doctor: "doctor", nurse: "nurse" };

const allergySelect = {
  id: true,
  groupCode: true,
  otherName: true,
  reaction: true,
  severity: true,
  status: true,
  createdAt: true,
  addedRole: true,
  addedBy: person,
  confirmedAt: true,
  confirmedBy: person,
  closedAt: true,
  closedBy: person,
  closeReason: true,
} as const;

type AllergyRow = {
  id: string;
  groupCode: string | null;
  otherName: string;
  reaction: string;
  severity: string;
  status: string;
  createdAt: Date;
  addedRole: string;
  addedBy: Person;
  confirmedAt: Date | null;
  confirmedBy: Person;
  closedAt: Date | null;
  closedBy: Person;
  closeReason: string;
};

function addedByText(role: string, who: Person) {
  if (role === "patient") return "the patient";
  if (role === "family") return `${who?.name ?? "a family member"} (family member)`;
  return `${nameOf(who)} (${ROLE_WORD[role] ?? role})`;
}

function shownAllergy(a: AllergyRow): ShownAllergy {
  const severity = a.severity as AllergySeverity;
  const status = a.status as AllergyStatus;
  return {
    id: a.id,
    label: allergyLabel(a),
    kind: a.groupCode ? (allergyGroupsByCode[a.groupCode]?.kind ?? "other") : "other",
    groupCode: a.groupCode,
    otherName: a.otherName,
    reaction: a.reaction,
    severity,
    severityLabel: ALLERGY_SEVERITIES[severity] ?? a.severity,
    status,
    statusLabel: ALLERGY_STATUSES[status] ?? a.status,
    added: hospitalTime(a.createdAt),
    addedBy: addedByText(a.addedRole, a.addedBy),
    // Staff entries are confirmed when added; only say so separately for reported ones.
    confirmed: a.confirmedAt && a.addedRole !== "doctor" && a.addedRole !== "nurse" ? hospitalTime(a.confirmedAt) : null,
    confirmedBy: a.confirmedAt && a.addedRole !== "doctor" && a.addedRole !== "nurse" ? nameOf(a.confirmedBy) : null,
    closed: a.closedAt ? hospitalTime(a.closedAt) : null,
    closedBy: a.closedAt ? nameOf(a.closedBy) : null,
    closeReason: a.closeReason,
  };
}

const isActive = (status: string) => ACTIVE_ALLERGY_STATUSES.includes(status as AllergyStatus);
const SEVERITY_ORDER: Record<string, number> = { severe: 0, moderate: 1, mild: 2, unknown: 3 };

/** Everything about allergies and alerts on one record. The caller checks who may see it. */
export async function allergyOverview(patientId: string): Promise<AllergyOverview> {
  const db = getDb();
  const [allergies, alerts, lastCheck] = await Promise.all([
    db.allergy.findMany({ where: { patientId }, select: allergySelect, orderBy: { createdAt: "desc" }, take: 300 }),
    db.patientAlert.findMany({
      where: { patientId },
      select: { id: true, code: true, note: true, createdAt: true, addedRole: true, addedBy: person, endedAt: true, endedBy: person, endReason: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.allergyCheck.findFirst({ where: { patientId }, select: { createdAt: true, checkedRole: true, checkedBy: person }, orderBy: { createdAt: "desc" } }),
  ]);
  const shown = allergies.map(shownAllergy);
  const active = shown.filter((a) => isActive(a.status)).sort((x, y) => SEVERITY_ORDER[x.severity]! - SEVERITY_ORDER[y.severity]!);
  return {
    allergies: [...active, ...shown.filter((a) => !isActive(a.status))],
    alerts: [
      ...alerts.filter((a) => !a.endedAt),
      ...alerts.filter((a) => a.endedAt),
    ].map((a) => ({
      id: a.id,
      code: a.code as AlertCode,
      label: ALERTS[a.code as AlertCode] ?? a.code,
      note: a.note,
      added: hospitalTime(a.createdAt),
      addedBy: addedByText(a.addedRole, a.addedBy),
      ended: a.endedAt ? hospitalTime(a.endedAt) : null,
      endedBy: a.endedAt ? nameOf(a.endedBy) : null,
      endReason: a.endReason,
    })),
    lastCheck: lastCheck ? { when: hospitalTime(lastCheck.createdAt), by: addedByText(lastCheck.checkedRole, lastCheck.checkedBy) } : null,
  };
}

export type ActiveAllergy = CheckedAllergy & { label: string; severity: AllergySeverity };

/** The allergies that count (reported or confirmed) for each patient, for the medicine check. */
export async function activeAllergies(patientIds: string[]): Promise<Map<string, ActiveAllergy[]>> {
  const byPatient = new Map<string, ActiveAllergy[]>(patientIds.map((id) => [id, []]));
  if (patientIds.length === 0) return byPatient;
  const rows = await getDb().allergy.findMany({
    where: { patientId: { in: patientIds }, status: { in: ACTIVE_ALLERGY_STATUSES } },
    select: { id: true, patientId: true, groupCode: true, otherName: true, status: true, severity: true },
  });
  for (const r of rows) byPatient.get(r.patientId)?.push({ ...r, label: allergyLabel(r), severity: r.severity as AllergySeverity });
  return byPatient;
}

/** Allergies patients reported, waiting for a doctor or nurse, on records the viewer can open (care team or department). */
export async function reportedAllergiesFor(viewer: Viewer) {
  if (!clinicalRoleOf(viewer.roles)) return [];
  const open = { endedAt: null } as const;
  const rows = await getDb().allergy.findMany({
    where: {
      status: "reported",
      patient: {
        OR: [
          { careTeam: { some: { userId: viewer.id, ...open } } },
          ...(viewer.departments.length ? [{ departmentCare: { some: { department: { in: viewer.departments }, ...open } } }] : []),
        ],
      },
    },
    select: { id: true, groupCode: true, otherName: true, createdAt: true, patient: { select: { id: true, mrn: true, givenName: true, familyName: true, birthDate: true } } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return rows.map((r) => ({ allergyId: r.id, label: allergyLabel(r), patient: r.patient }));
}

/* ------------------------------------------------------------------ writing */

export type AllergyError = "NOT_CLINICAL" | "NO_ACCESS" | "NOT_FOUND" | "DUPLICATE" | "NOT_WAITING";
export type AllergyResult<T = object> = ({ ok: true } & T) | { ok: false; error: AllergyError };

type NewAllergy = { patientId: string; group: string; otherName: string; reaction: string; severity: AllergySeverity };

async function clinicianWithAccess(viewer: Viewer, patientId: string) {
  const role = clinicalRoleOf(viewer.roles);
  if (!role) return { ok: false as const, error: "NOT_CLINICAL" as const };
  const access = await getPatientAccess(viewer, patientId);
  return access ? { ok: true as const, role, access } : { ok: false as const, error: "NO_ACCESS" as const };
}

function what(input: NewAllergy) {
  const groupCode = input.group === "other" ? null : input.group;
  return { groupCode, otherName: groupCode ? "" : input.otherName };
}

/** Whether the same allergy is already reported or on the record. */
async function alreadyThere(patientId: string, groupCode: string | null, otherName: string) {
  const same = await getDb().allergy.findFirst({
    where: {
      patientId,
      status: { in: ACTIVE_ALLERGY_STATUSES },
      ...(groupCode ? { groupCode } : { groupCode: null, otherName: { equals: otherName, mode: "insensitive" as const } }),
    },
    select: { id: true },
  });
  return !!same;
}

/** Saves a new allergy. The database refuses a second active entry for the same allergy (also two at once). */
async function insertAllergy(data: Prisma.AllergyUncheckedCreateInput & { groupCode: string | null; otherName: string }) {
  if (await alreadyThere(data.patientId, data.groupCode, data.otherName)) return null;
  try {
    return (await getDb().allergy.create({ data, select: { id: true } })).id;
  } catch (error) {
    if (await alreadyThere(data.patientId, data.groupCode, data.otherName)) return null;
    throw error;
  }
}

/** A doctor or nurse with access adds an allergy: it is on the record at once. */
export async function addAllergy(viewer: Viewer, input: NewAllergy): Promise<AllergyResult> {
  const allowed = await clinicianWithAccess(viewer, input.patientId);
  if (!allowed.ok) return allowed;
  const now = new Date();
  const id = await insertAllergy({
    patientId: input.patientId,
    ...what(input),
    reaction: input.reaction,
    severity: input.severity,
    status: "confirmed",
    addedById: viewer.id,
    addedRole: allowed.role,
    confirmedAt: now,
    confirmedById: viewer.id,
  });
  if (!id) return { ok: false, error: "DUPLICATE" };
  // Ids only: what the allergy is stays out of the audit trail.
  await audit({ action: "allergy.added", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: input.patientId, details: { allergyId: id, basis: allowed.access.basis } });
  return { ok: true };
}

/** The patient, or a family member who may act, reports an allergy. A doctor or nurse then confirms it or not. */
export async function reportAllergy(by: { kind: "patient" | "family"; userId: string; patientId: string; accessId?: string }, input: NewAllergy): Promise<AllergyResult> {
  const id = await insertAllergy({
    patientId: by.patientId,
    ...what(input),
    reaction: input.reaction,
    severity: input.severity,
    status: "reported",
    addedById: by.userId,
    addedRole: by.kind,
  });
  if (!id) return { ok: false, error: "DUPLICATE" };
  await audit({
    action: "allergy.reported",
    actorId: by.userId,
    actorRole: by.kind,
    targetType: "patient",
    targetId: by.patientId,
    details: { allergyId: id, ...(by.accessId ? { accessId: by.accessId } : {}) },
  });
  return { ok: true };
}

async function allergyPatient(allergyId: string) {
  return getDb().allergy.findUnique({ where: { id: allergyId }, select: { patientId: true, status: true } });
}

/** A doctor or nurse confirms a reported allergy, and may correct the reaction and severity. */
export async function confirmAllergy(viewer: Viewer, input: { allergyId: string; reaction: string; severity: AllergySeverity }): Promise<AllergyResult<{ patientId: string }>> {
  const allergy = await allergyPatient(input.allergyId);
  if (!allergy) return { ok: false, error: "NOT_FOUND" };
  const allowed = await clinicianWithAccess(viewer, allergy.patientId);
  if (!allowed.ok) return allowed;
  const { count } = await getDb().allergy.updateMany({
    where: { id: input.allergyId, status: "reported" },
    data: { status: "confirmed", confirmedAt: new Date(), confirmedById: viewer.id, reaction: input.reaction, severity: input.severity },
  });
  if (count !== 1) return { ok: false, error: "NOT_WAITING" };
  await audit({ action: "allergy.confirmed", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: allergy.patientId, details: { allergyId: input.allergyId, basis: allowed.access.basis } });
  return { ok: true, patientId: allergy.patientId };
}

/** A doctor or nurse does not add a reported allergy, or removes one from the record. The patient sees the reason. */
export async function closeAllergy(viewer: Viewer, allergyId: string, reason: string): Promise<AllergyResult<{ patientId: string; removed: boolean }>> {
  const allergy = await allergyPatient(allergyId);
  if (!allergy) return { ok: false, error: "NOT_FOUND" };
  const allowed = await clinicianWithAccess(viewer, allergy.patientId);
  if (!allowed.ok) return allowed;
  if (!isActive(allergy.status)) return { ok: false, error: "NOT_WAITING" };
  const removed = allergy.status === "confirmed";
  const { count } = await getDb().allergy.updateMany({
    where: { id: allergyId, status: allergy.status },
    data: { status: removed ? "removed" : "not_confirmed", closedAt: new Date(), closedById: viewer.id, closeReason: reason },
  });
  if (count !== 1) return { ok: false, error: "NOT_WAITING" };
  await audit({
    action: removed ? "allergy.removed" : "allergy.not_confirmed",
    actorId: viewer.id,
    actorRole: allowed.role,
    targetType: "patient",
    targetId: allergy.patientId,
    details: { allergyId, basis: allowed.access.basis },
  });
  return { ok: true, patientId: allergy.patientId, removed };
}

/** A doctor or nurse went through the allergy list with the patient (also "no known allergies"). */
export async function checkAllergies(viewer: Viewer, patientId: string): Promise<AllergyResult> {
  const allowed = await clinicianWithAccess(viewer, patientId);
  if (!allowed.ok) return allowed;
  await getDb().allergyCheck.create({ data: { patientId, checkedById: viewer.id, checkedRole: allowed.role } });
  await audit({ action: "allergy.checked", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: patientId, details: { basis: allowed.access.basis } });
  return { ok: true };
}

/** A doctor or nurse adds an alert. One active alert of each kind per record. */
export async function addAlert(viewer: Viewer, input: { patientId: string; code: AlertCode; note: string }): Promise<AllergyResult> {
  const allowed = await clinicianWithAccess(viewer, input.patientId);
  if (!allowed.ok) return allowed;
  const db = getDb();
  const active = () => db.patientAlert.findFirst({ where: { patientId: input.patientId, code: input.code, endedAt: null }, select: { id: true } });
  if (await active()) return { ok: false, error: "DUPLICATE" };
  let id: string;
  try {
    id = (await db.patientAlert.create({ data: { patientId: input.patientId, code: input.code, note: input.note, addedById: viewer.id, addedRole: allowed.role }, select: { id: true } })).id;
  } catch (error) {
    if (await active()) return { ok: false, error: "DUPLICATE" };
    throw error;
  }
  await audit({ action: "alert.added", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: input.patientId, details: { alertId: id, basis: allowed.access.basis } });
  return { ok: true };
}

/** A doctor or nurse ends an alert (for example after the birth, or when an interpreter is no longer needed). */
export async function endAlert(viewer: Viewer, alertId: string, reason: string): Promise<AllergyResult<{ patientId: string }>> {
  const db = getDb();
  const alert = await db.patientAlert.findUnique({ where: { id: alertId }, select: { patientId: true } });
  if (!alert) return { ok: false, error: "NOT_FOUND" };
  const allowed = await clinicianWithAccess(viewer, alert.patientId);
  if (!allowed.ok) return allowed;
  const { count } = await db.patientAlert.updateMany({ where: { id: alertId, endedAt: null }, data: { endedAt: new Date(), endedById: viewer.id, endReason: reason } });
  if (count !== 1) return { ok: false, error: "NOT_WAITING" };
  await audit({ action: "alert.ended", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: alert.patientId, details: { alertId, basis: allowed.access.basis } });
  return { ok: true, patientId: alert.patientId };
}
