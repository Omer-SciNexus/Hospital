import "server-only";
import { BREAK_GLASS_HOURS, clinicalRoleOf, type BreakGlassReason, type ReviewOutcome } from "@/config/access";
import { audit } from "../audit";
import { getDb } from "../db";
import { decideAccess, type PatientAccess } from "./access-rules";

export type { PatientAccess } from "./access-rules";

const HOUR_MS = 60 * 60 * 1000;

/** The parts of the signed-in user that access depends on. Always read from the session, never a form. */
export interface Viewer {
  id: string;
  roles: string[];
  departments: string[];
}

const open = { endedAt: null } as const;

/**
 * Why `viewer` may open this patient's record, or null when they may not.
 * Only doctors and nurses get clinical access:
 * - care team: they joined the patient's care team;
 * - department: one of their departments is caring for the patient now;
 * - emergency: they used "break the glass" in the last few hours.
 */
export async function getPatientAccess(viewer: Viewer, patientId: string): Promise<PatientAccess | null> {
  if (!clinicalRoleOf(viewer.roles)) return null;
  const db = getDb();
  const now = new Date();
  const [careTeam, departmentCare, emergency] = await Promise.all([
    db.careTeamMember.findFirst({ where: { patientId, userId: viewer.id, ...open }, select: { id: true } }),
    viewer.departments.length
      ? db.departmentCare.findMany({ where: { patientId, department: { in: viewer.departments }, ...open }, select: { department: true } })
      : Promise.resolve([]),
    db.emergencyAccess.findFirst({
      where: { patientId, userId: viewer.id, expiresAt: { gt: now } },
      select: { id: true, expiresAt: true },
      orderBy: { expiresAt: "desc" },
    }),
  ]);
  return decideAccess({
    clinicalRole: clinicalRoleOf(viewer.roles),
    inCareTeam: !!careTeam,
    departments: departmentCare.map((d) => d.department),
    emergency,
  });
}

/** The patients a doctor or nurse can open without breaking the glass, plus their open emergency accesses. */
export async function listMyPatients(viewer: Viewer) {
  if (!clinicalRoleOf(viewer.roles)) return { careTeam: [], department: [], emergency: [] };
  const db = getDb();
  const patient = { select: { id: true, mrn: true, givenName: true, familyName: true, birthDate: true } } as const;
  const [careTeam, department, emergency] = await Promise.all([
    db.careTeamMember.findMany({ where: { userId: viewer.id, ...open }, select: { addedAt: true, patient }, orderBy: { addedAt: "desc" }, take: 200 }),
    viewer.departments.length
      ? db.departmentCare.findMany({
          where: { department: { in: viewer.departments }, ...open },
          select: { department: true, startedAt: true, patient },
          orderBy: { startedAt: "desc" },
          take: 200,
        })
      : Promise.resolve([]),
    db.emergencyAccess.findMany({ where: { userId: viewer.id, expiresAt: { gt: new Date() } }, select: { expiresAt: true, patient }, orderBy: { expiresAt: "desc" } }),
  ]);
  return { careTeam, department, emergency };
}

/* ------------------------------------------------------------------ break the glass */

export type BreakGlassResult = { ok: true; expiresAt: Date } | { ok: false; error: "NOT_CLINICAL" | "NOT_FOUND" | "HAS_ACCESS" };

/** Opens a patient outside the usual rules, for a short time, with a reason. Every use is reviewed. */
export async function breakTheGlass(viewer: Viewer, patientId: string, category: BreakGlassReason, reason: string): Promise<BreakGlassResult> {
  const role = clinicalRoleOf(viewer.roles);
  if (!role) return { ok: false, error: "NOT_CLINICAL" };
  const db = getDb();
  if (!(await db.patient.findUnique({ where: { id: patientId }, select: { id: true } }))) return { ok: false, error: "NOT_FOUND" };
  const current = await getPatientAccess(viewer, patientId);
  if (current && current.basis !== "emergency") return { ok: false, error: "HAS_ACCESS" };

  const expiresAt = new Date(Date.now() + BREAK_GLASS_HOURS * HOUR_MS);
  const access = await db.emergencyAccess.create({ data: { patientId, userId: viewer.id, category, reason, expiresAt }, select: { id: true } });
  await audit({ action: "patient.emergency_access", actorId: viewer.id, actorRole: role, targetType: "patient", targetId: patientId, details: { accessId: access.id, category, departments: viewer.departments.join(",") } });
  return { ok: true, expiresAt };
}

/* ------------------------------------------------------------------ care team */

export type CareTeamResult = { ok: true } | { ok: false; error: "NOT_CLINICAL" | "NO_ACCESS" | "ALREADY" | "NOT_MEMBER" };

/**
 * A doctor or nurse joins the care team of a patient they can already see through their department.
 * Emergency access is not enough: it must stay short.
 */
export async function joinCareTeam(viewer: Viewer, patientId: string): Promise<CareTeamResult> {
  const role = clinicalRoleOf(viewer.roles);
  if (!role) return { ok: false, error: "NOT_CLINICAL" };
  const access = await getPatientAccess(viewer, patientId);
  if (access?.basis === "care_team") return { ok: false, error: "ALREADY" };
  if (access?.basis !== "department") return { ok: false, error: "NO_ACCESS" };
  await getDb().careTeamMember.create({ data: { patientId, userId: viewer.id, role } });
  await audit({ action: "patient.care_team_joined", actorId: viewer.id, actorRole: role, targetType: "patient", targetId: patientId });
  return { ok: true };
}

export async function leaveCareTeam(viewer: Viewer, patientId: string): Promise<CareTeamResult> {
  const { count } = await getDb().careTeamMember.updateMany({ where: { patientId, userId: viewer.id, ...open }, data: { endedAt: new Date() } });
  if (count === 0) return { ok: false, error: "NOT_MEMBER" };
  await audit({ action: "patient.care_team_left", actorId: viewer.id, actorRole: clinicalRoleOf(viewer.roles), targetType: "patient", targetId: patientId });
  return { ok: true };
}

/* ------------------------------------------------------------------ department care (reception) */

export type DepartmentCareResult = { ok: true } | { ok: false; error: "NOT_FOUND" | "ALREADY" };

export async function startDepartmentCare(patientId: string, department: string, staffId: string): Promise<DepartmentCareResult> {
  const db = getDb();
  if (!(await db.patient.findUnique({ where: { id: patientId }, select: { id: true } }))) return { ok: false, error: "NOT_FOUND" };
  if (await db.departmentCare.findFirst({ where: { patientId, department, ...open }, select: { id: true } })) return { ok: false, error: "ALREADY" };
  const care = await db.departmentCare.create({ data: { patientId, department, startedById: staffId }, select: { id: true } });
  await audit({ action: "patient.department_care_started", actorId: staffId, actorRole: "reception", targetType: "patient", targetId: patientId, details: { careId: care.id, department } });
  return { ok: true };
}

export async function endDepartmentCare(careId: string, staffId: string) {
  const db = getDb();
  const care = await db.departmentCare.findFirst({ where: { id: careId, ...open }, select: { patientId: true, department: true } });
  if (!care) return false;
  const { count } = await db.departmentCare.updateMany({ where: { id: careId, ...open }, data: { endedAt: new Date(), endedById: staffId } });
  if (count !== 1) return false;
  await audit({
    action: "patient.department_care_ended",
    actorId: staffId,
    actorRole: "reception",
    targetType: "patient",
    targetId: care.patientId,
    details: { careId, department: care.department },
  });
  return true;
}

/* ------------------------------------------------------------------ review (admin) */

export type ReviewResult = { ok: true } | { ok: false; error: "NOT_FOUND" | "OWN" | "DONE" };

/** An admin checks one emergency access. Nobody reviews their own. */
export async function reviewEmergencyAccess(id: string, outcome: ReviewOutcome, note: string, adminId: string): Promise<ReviewResult> {
  const db = getDb();
  const access = await db.emergencyAccess.findUnique({ where: { id }, select: { userId: true, patientId: true, reviewedAt: true } });
  if (!access) return { ok: false, error: "NOT_FOUND" };
  if (access.userId === adminId) return { ok: false, error: "OWN" };
  const { count } = await db.emergencyAccess.updateMany({
    where: { id, reviewedAt: null },
    data: { reviewedAt: new Date(), reviewedById: adminId, reviewOutcome: outcome, reviewNote: note || null },
  });
  if (count !== 1) return { ok: false, error: "DONE" };
  await audit({
    action: "patient.emergency_access_reviewed",
    actorId: adminId,
    actorRole: "admin",
    targetType: "emergency_access",
    targetId: id,
    details: { outcome, patientId: access.patientId, staffId: access.userId },
  });
  return { ok: true };
}
