import "server-only";
import { clinicalRoleOf } from "@/config/access";
import { BED_CLOSED_REASONS, type BedClosedReason } from "@/config/stays";
import { NEWS_BANDS, REVIEW_BANDS, type NewsBand } from "@/config/vitals";
import { ageOn } from "@/lib/family/rules";
import { audit } from "../audit";
import { getDb } from "../db";
import type { Viewer } from "../patients/access";
import { byLabel, dbRefusal, departmentName, patientSelect, shortDay, type DbRefusal } from "./shared";

/* ------------------------------------------------------------------ admin */

export interface AdminWard {
  id: string;
  name: string;
  department: string;
  departmentName: string;
  closed: boolean;
  patients: number;
  beds: { id: string; label: string; status: "open" | "closed" | "removed"; reason: string; reasonCode: string; occupied: boolean }[];
}

export async function listWardsForAdmin(): Promise<AdminWard[]> {
  const wards = await getDb().ward.findMany({
    select: {
      id: true,
      name: true,
      department: true,
      closedAt: true,
      beds: { select: { id: true, label: true, status: true, closedReason: true, stays: { where: { status: "admitted" }, select: { id: true } } } },
      _count: { select: { stays: { where: { status: "admitted" } } } },
    },
    orderBy: [{ closedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
  });
  return wards.map((w) => ({
    id: w.id,
    name: w.name,
    department: w.department,
    departmentName: departmentName(w.department),
    closed: !!w.closedAt,
    patients: w._count.stays,
    beds: [...w.beds].sort(byLabel).map((b) => ({
      id: b.id,
      label: b.label,
      status: b.status as AdminWard["beds"][number]["status"],
      reason: BED_CLOSED_REASONS[b.closedReason as BedClosedReason] ?? "",
      reasonCode: b.closedReason,
      occupied: b.stays.length > 0,
    })),
  }));
}

export type WardAdminError = "NOT_FOUND" | "NO_CHANGE" | DbRefusal;
export type WardAdminResult = { ok: true } | { ok: false; error: WardAdminError };

async function refused<T>(work: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: DbRefusal }> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    const refusal = dbRefusal(error);
    if (refusal) return { ok: false, error: refusal };
    throw error;
  }
}

export async function createWard(adminId: string, input: { name: string; department: string }): Promise<WardAdminResult> {
  const result = await refused(() => getDb().ward.create({ data: input, select: { id: true } }));
  if (!result.ok) return result;
  await audit({ action: "ward.created", actorId: adminId, actorRole: "admin", targetType: "ward", targetId: result.value.id, details: { department: input.department } });
  return { ok: true };
}

/** A ward closes only when nobody is in it (the database checks this too). Reopening is always possible. */
export async function setWardClosed(adminId: string, wardId: string, closed: boolean): Promise<WardAdminResult> {
  const result = await refused(() =>
    getDb().ward.updateMany({ where: { id: wardId, closedAt: closed ? null : { not: null } }, data: { closedAt: closed ? new Date() : null } }),
  );
  if (!result.ok) return result;
  if (result.value.count !== 1) return { ok: false, error: "NO_CHANGE" };
  await audit({ action: closed ? "ward.closed" : "ward.reopened", actorId: adminId, actorRole: "admin", targetType: "ward", targetId: wardId });
  return { ok: true };
}

export async function addBeds(adminId: string, wardId: string, labels: string[]): Promise<WardAdminResult & { count?: number }> {
  const db = getDb();
  if (!(await db.ward.findUnique({ where: { id: wardId }, select: { id: true } }))) return { ok: false, error: "NOT_FOUND" };
  // All or nothing: one name already in the ward refuses the whole list.
  const result = await refused(() => db.bed.createMany({ data: labels.map((label) => ({ wardId, label })) }));
  if (!result.ok) return result;
  await audit({ action: "ward.beds_added", actorId: adminId, actorRole: "admin", targetType: "ward", targetId: wardId, details: { count: result.value.count } });
  return { ok: true, count: result.value.count };
}

/** Open, close (with a reason) or remove a bed for good. Only an empty bed can be closed or removed. */
export async function setBedStatus(adminId: string, input: { bedId: string; status: "open" | "closed" | "removed"; reason: BedClosedReason | "" }): Promise<WardAdminResult> {
  const db = getDb();
  const bed = await db.bed.findUnique({ where: { id: input.bedId }, select: { wardId: true, status: true, closedReason: true } });
  if (!bed || bed.status === "removed") return { ok: false, error: "NOT_FOUND" };
  const reason = input.status === "closed" ? input.reason : "";
  if (bed.status === input.status && bed.closedReason === reason) return { ok: false, error: "NO_CHANGE" };
  const result = await refused(() => db.bed.updateMany({ where: { id: input.bedId, status: bed.status }, data: { status: input.status, closedReason: reason } }));
  if (!result.ok) return result;
  if (result.value.count !== 1) return { ok: false, error: "NO_CHANGE" };
  await audit({ action: "ward.bed_status", actorId: adminId, actorRole: "admin", targetType: "ward", targetId: bed.wardId, details: { bedId: input.bedId, status: input.status } });
  return { ok: true };
}

/* ------------------------------------------------------------------ ward board (doctors, nurses) */

/** Wards of the viewer's departments. */
export async function wardsForStaff(viewer: Viewer) {
  if (!clinicalRoleOf(viewer.roles) || viewer.departments.length === 0) return [];
  const wards = await getDb().ward.findMany({
    where: { department: { in: viewer.departments }, closedAt: null },
    select: { id: true, name: true, department: true, _count: { select: { stays: { where: { status: "admitted" } } } } },
    orderBy: { name: "asc" },
  });
  return wards.map((w) => ({ id: w.id, name: w.name, departmentName: departmentName(w.department), patients: w._count.stays }));
}

export interface BoardPatient {
  stayId: string;
  patientId: string;
  name: string;
  mrn: string;
  age: number;
  since: string;
  news2: { score: number; band: NewsBand; label: string } | null;
  needsReview: boolean;
}

export interface WardBoard {
  id: string;
  name: string;
  department: string;
  departmentName: string;
  beds: { id: string; label: string; status: "open" | "closed"; reason: string; patient: BoardPatient | null }[];
  waiting: BoardPatient[];
}

/** One ward of the viewer's departments: every bed, who is in it, and who waits for a bed. */
export async function wardBoard(viewer: Viewer, wardId: string): Promise<WardBoard | null> {
  if (!clinicalRoleOf(viewer.roles)) return null;
  const db = getDb();
  const ward = await db.ward.findFirst({
    where: { id: wardId, department: { in: viewer.departments }, closedAt: null },
    select: { id: true, name: true, department: true, beds: { where: { status: { not: "removed" } }, select: { id: true, label: true, status: true, closedReason: true } } },
  });
  if (!ward) return null;
  const stays = await db.hospitalStay.findMany({
    where: { wardId, status: "admitted" },
    select: { id: true, bedId: true, admittedAt: true, patient: patientSelect },
    orderBy: { admittedAt: "asc" },
  });
  const patientIds = stays.map((s) => s.patient.id);
  const [latest, toReview] = await Promise.all([
    db.vitalSigns.findMany({
      where: { patientId: { in: patientIds }, status: "valid", news2: { not: null } },
      select: { patientId: true, news2: true, news2Band: true },
      orderBy: { measuredAt: "desc" },
      distinct: ["patientId"],
    }),
    db.vitalSigns.findMany({
      where: { patientId: { in: patientIds }, status: "valid", reviewedAt: null, news2Band: { in: REVIEW_BANDS } },
      select: { patientId: true },
      distinct: ["patientId"],
    }),
  ]);
  const scoreOf = new Map(latest.map((v) => [v.patientId, v]));
  const reviewSet = new Set(toReview.map((v) => v.patientId));
  const now = new Date();
  const board = (s: (typeof stays)[number]): BoardPatient => {
    const v = scoreOf.get(s.patient.id);
    const band = v?.news2Band as NewsBand | undefined;
    return {
      stayId: s.id,
      patientId: s.patient.id,
      name: `${s.patient.givenName} ${s.patient.familyName}`,
      mrn: s.patient.mrn,
      age: ageOn(s.patient.birthDate, now),
      since: shortDay(s.admittedAt),
      news2: v && band ? { score: v.news2 ?? 0, band, label: NEWS_BANDS[band].short } : null,
      needsReview: reviewSet.has(s.patient.id),
    };
  };
  const inBed = new Map(stays.filter((s) => s.bedId).map((s) => [s.bedId as string, s]));
  return {
    id: ward.id,
    name: ward.name,
    department: ward.department,
    departmentName: departmentName(ward.department),
    beds: [...ward.beds].sort(byLabel).map((b) => {
      const stay = inBed.get(b.id);
      return {
        id: b.id,
        label: b.label,
        status: b.status as "open" | "closed",
        reason: BED_CLOSED_REASONS[b.closedReason as BedClosedReason] ?? "",
        patient: stay ? board(stay) : null,
      };
    }),
    waiting: stays.filter((s) => !s.bedId).map(board),
  };
}

/* ------------------------------------------------------------------ reception */

/** Who is in which ward and bed, for the front desk. Names and places only, nothing clinical. */
export async function whoIsWhere() {
  const stays = await getDb().hospitalStay.findMany({
    where: { status: "admitted" },
    select: { admittedAt: true, ward: { select: { name: true, department: true } }, bed: { select: { label: true } }, patient: patientSelect },
    take: 2000,
  });
  const wards = new Map<string, { name: string; departmentName: string; patients: { id: string; name: string; mrn: string; birthDate: string; bed: string | null; since: string }[] }>();
  for (const s of stays) {
    const ward = wards.get(s.ward.name) ?? { name: s.ward.name, departmentName: departmentName(s.ward.department), patients: [] };
    ward.patients.push({
      id: s.patient.id,
      name: `${s.patient.familyName}, ${s.patient.givenName}`,
      mrn: s.patient.mrn,
      birthDate: s.patient.birthDate.toISOString().slice(0, 10),
      bed: s.bed?.label ?? null,
      since: shortDay(s.admittedAt),
    });
    wards.set(s.ward.name, ward);
  }
  return [...wards.values()]
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    // Patients in a bed first (in bed order), then those waiting for a bed.
    .map((w) => ({ ...w, patients: w.patients.sort((a, b) => byLabel({ label: a.bed ?? "￿" }, { label: b.bed ?? "￿" })) }));
}
