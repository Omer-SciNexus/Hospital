import "server-only";
import { clinicalRoleOf } from "@/config/access";
import { DESTINATIONS, type Destination } from "@/config/stays";
import { moveAllowed } from "@/lib/stays/rules";
import { audit } from "../audit";
import { getDb } from "../db";
import { hospitalTime } from "../hospital-time";
import { getPatientAccess, type Viewer } from "../patients/access";
import { byLabel, dbRefusal, departmentName, nameOf, person, shortDay, type DbRefusal } from "./shared";

/* ------------------------------------------------------------------ shown to staff */

export interface StayInfo {
  id: string;
  status: "admitted" | "discharged" | "cancelled";
  wardId: string;
  ward: string;
  department: string;
  departmentName: string;
  bedId: string | null;
  bed: string | null;
  admitted: string;
  admittedDay: string;
  admittedBy: string;
  reason: string;
  discharged: { when: string; day: string; by: string; destination: string } | null;
  cancelled: { when: string; by: string; reason: string } | null;
  moves: { id: string; when: string; ward: string; bed: string | null; by: string }[];
  /** The discharge letter: not written, a draft (only its author sees the text) or signed. */
  letter: { state: "draft" | "signed"; by: string } | null;
}

const staySelect = {
  id: true,
  status: true,
  reason: true,
  admittedAt: true,
  admittedBy: person,
  dischargedAt: true,
  dischargedBy: person,
  destination: true,
  cancelledAt: true,
  cancelledBy: person,
  cancelReason: true,
  ward: { select: { id: true, name: true, department: true } },
  bed: { select: { id: true, label: true } },
  moves: { select: { id: true, movedAt: true, movedBy: person, ward: { select: { name: true } }, bed: { select: { label: true } } }, orderBy: { movedAt: "asc" } },
  letter: { select: { signedAt: true, author: person } },
} as const;

type StayRow = {
  id: string;
  status: string;
  reason: string;
  admittedAt: Date;
  admittedBy: Parameters<typeof nameOf>[0];
  dischargedAt: Date | null;
  dischargedBy: Parameters<typeof nameOf>[0];
  destination: string | null;
  cancelledAt: Date | null;
  cancelledBy: Parameters<typeof nameOf>[0];
  cancelReason: string;
  ward: { id: string; name: string; department: string };
  bed: { id: string; label: string } | null;
  moves: { id: string; movedAt: Date; movedBy: Parameters<typeof nameOf>[0]; ward: { name: string }; bed: { label: string } | null }[];
  letter: { signedAt: Date | null; author: Parameters<typeof nameOf>[0] } | null;
};

function shown(s: StayRow): StayInfo {
  return {
    id: s.id,
    status: s.status as StayInfo["status"],
    wardId: s.ward.id,
    ward: s.ward.name,
    department: s.ward.department,
    departmentName: departmentName(s.ward.department),
    bedId: s.bed?.id ?? null,
    bed: s.bed?.label ?? null,
    admitted: hospitalTime(s.admittedAt),
    admittedDay: shortDay(s.admittedAt),
    admittedBy: nameOf(s.admittedBy),
    reason: s.reason,
    discharged: s.dischargedAt
      ? { when: hospitalTime(s.dischargedAt), day: shortDay(s.dischargedAt), by: nameOf(s.dischargedBy), destination: DESTINATIONS[s.destination as Destination] ?? "" }
      : null,
    cancelled: s.cancelledAt ? { when: hospitalTime(s.cancelledAt), by: nameOf(s.cancelledBy), reason: s.cancelReason } : null,
    moves: s.moves.map((m) => ({ id: m.id, when: hospitalTime(m.movedAt), ward: m.ward.name, bed: m.bed?.label ?? null, by: nameOf(m.movedBy) })),
    letter: s.letter ? { state: s.letter.signedAt ? "signed" : "draft", by: nameOf(s.letter.author) } : null,
  };
}

/** The open stay and the past ones on a record. The caller checks who may see them. */
export async function staysForStaff(patientId: string): Promise<{ current: StayInfo | null; past: StayInfo[] }> {
  const rows = await getDb().hospitalStay.findMany({ where: { patientId }, select: staySelect, orderBy: { admittedAt: "desc" }, take: 50 });
  const stays = rows.map(shown);
  return { current: stays.find((s) => s.status === "admitted") ?? null, past: stays.filter((s) => s.status !== "admitted") };
}

/** Stays a doctor can write a discharge letter for: open or discharged, without a letter yet. */
export async function letterChoices(patientId: string) {
  const rows = await getDb().hospitalStay.findMany({
    where: { patientId, status: { in: ["admitted", "discharged"] }, letter: null },
    select: { id: true, admittedAt: true, dischargedAt: true, ward: { select: { name: true } } },
    orderBy: { admittedAt: "desc" },
    take: 10,
  });
  return rows.map((s) => ({ id: s.id, label: `Discharge letter · ${stayLabel(s.ward.name, s.admittedAt, s.dischargedAt)}` }));
}

/** "Ward 3B · 12 Dec 2026 to 16 Dec 2026", or "· since 12 Dec 2026" while the patient is in. */
export function stayLabel(ward: string, admittedAt: Date, dischargedAt: Date | null) {
  return dischargedAt ? `${ward} · ${shortDay(admittedAt)} to ${shortDay(dischargedAt)}` : `${ward} · since ${shortDay(admittedAt)}`;
}

/* ------------------------------------------------------------------ shown to patients and family */

export interface PatientStay {
  id: string;
  current: boolean;
  /** The departments of the wards, in order ("Cardiology, Neurology"). */
  department: string;
  /** Wards in the order the patient was in them. Never the bed. */
  wards: { name: string; since: string }[];
  admitted: string;
  discharged: string | null;
  destination: string | null;
  letterSigned: boolean;
}

export async function staysForPatient(patientId: string): Promise<PatientStay[]> {
  const rows = await getDb().hospitalStay.findMany({
    where: { patientId, status: { in: ["admitted", "discharged"] } },
    select: {
      id: true,
      status: true,
      admittedAt: true,
      dischargedAt: true,
      destination: true,
      moves: { select: { movedAt: true, ward: { select: { name: true, department: true } } }, orderBy: { movedAt: "asc" } },
      letter: { select: { signedAt: true } },
    },
    orderBy: { admittedAt: "desc" },
    take: 50,
  });
  return rows.map((s) => {
    const wards: PatientStay["wards"] = [];
    for (const m of s.moves) if (wards.at(-1)?.name !== m.ward.name) wards.push({ name: m.ward.name, since: shortDay(m.movedAt) });
    return {
      id: s.id,
      current: s.status === "admitted",
      department: [...new Set(s.moves.map((m) => departmentName(m.ward.department)))].join(", "),
      wards,
      admitted: shortDay(s.admittedAt),
      discharged: s.dischargedAt ? shortDay(s.dischargedAt) : null,
      destination: s.destination ? (DESTINATIONS[s.destination as Destination] ?? null) : null,
      letterSigned: !!s.letter?.signedAt,
    };
  });
}

/* ------------------------------------------------------------------ choosing a ward and bed */

export interface WardChoice {
  id: string;
  name: string;
  department: string;
  departmentName: string;
  freeBeds: { id: string; label: string }[];
}

/** Open wards with their free open beds, for admitting or moving a patient. */
export async function wardChoices(): Promise<WardChoice[]> {
  const wards = await getDb().ward.findMany({
    where: { closedAt: null },
    select: { id: true, name: true, department: true, beds: { where: { status: "open", stays: { none: { status: "admitted" } } }, select: { id: true, label: true } } },
    orderBy: { name: "asc" },
  });
  return wards.map((w) => ({ id: w.id, name: w.name, department: w.department, departmentName: departmentName(w.department), freeBeds: [...w.beds].sort(byLabel) }));
}

/* ------------------------------------------------------------------ writing */

export type StayError = "NOT_CLINICAL" | "NOT_DOCTOR" | "NO_ACCESS" | "NOT_FOUND" | "NOT_OPEN" | "NO_WARD" | "SAME_PLACE" | "OTHER_DEPARTMENT" | "CHANGED" | DbRefusal;
export type StayResult<T = object> = ({ ok: true } & T) | { ok: false; error: StayError };

async function clinician(viewer: Viewer, patientId: string, doctorOnly: boolean) {
  const role = clinicalRoleOf(viewer.roles);
  if (!role) return { ok: false as const, error: "NOT_CLINICAL" as const };
  if (doctorOnly && role !== "doctor") return { ok: false as const, error: "NOT_DOCTOR" as const };
  const access = await getPatientAccess(viewer, patientId);
  return access ? { ok: true as const, role, access } : { ok: false as const, error: "NO_ACCESS" as const };
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["$transaction"]>[0]>[0];

/** The ward's department starts caring for the patient, so its doctors and nurses can open the record. */
async function openDepartmentCare(tx: Tx, patientId: string, department: string, staffId: string) {
  const open = await tx.departmentCare.findFirst({ where: { patientId, department, endedAt: null }, select: { id: true } });
  if (open) return null;
  return (await tx.departmentCare.create({ data: { patientId, department, startedById: staffId }, select: { id: true } })).id;
}

/** A doctor admits a patient to a ward, with or without a bed. */
export async function admitPatient(viewer: Viewer, input: { patientId: string; wardId: string; bedId: string | null; reason: string }): Promise<StayResult<{ stayId: string }>> {
  const allowed = await clinician(viewer, input.patientId, true);
  if (!allowed.ok) return allowed;
  const db = getDb();
  const ward = await db.ward.findUnique({ where: { id: input.wardId }, select: { department: true, closedAt: true } });
  if (!ward) return { ok: false, error: "NO_WARD" };
  if (ward.closedAt) return { ok: false, error: "WARD_CLOSED" };
  try {
    const { stayId, careId } = await db.$transaction(async (tx) => {
      const stay = await tx.hospitalStay.create({
        data: { patientId: input.patientId, wardId: input.wardId, bedId: input.bedId, reason: input.reason, admittedById: viewer.id },
        select: { id: true },
      });
      await tx.stayMove.create({ data: { stayId: stay.id, wardId: input.wardId, bedId: input.bedId, movedById: viewer.id, movedRole: allowed.role } });
      return { stayId: stay.id, careId: await openDepartmentCare(tx, input.patientId, ward.department, viewer.id) };
    });
    await audit({ action: "stay.admitted", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: input.patientId, details: { stayId, wardId: input.wardId, basis: allowed.access.basis } });
    if (careId) {
      await audit({ action: "patient.department_care_started", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: input.patientId, details: { careId, department: ward.department, stayId } });
    }
    return { ok: true, stayId };
  } catch (error) {
    const refusal = dbRefusal(error);
    if (refusal) return { ok: false, error: refusal };
    throw error;
  }
}

async function openStay(stayId: string) {
  return getDb().hospitalStay.findFirst({
    where: { id: stayId, status: "admitted" },
    select: { patientId: true, wardId: true, bedId: true, ward: { select: { department: true } } },
  });
}

/** A doctor or nurse gives the patient a bed, or moves them to another bed or ward. */
export async function moveStay(viewer: Viewer, input: { stayId: string; wardId: string; bedId: string | null }): Promise<StayResult<{ patientId: string }>> {
  const db = getDb();
  const stay = await openStay(input.stayId);
  if (!stay) return { ok: false, error: "NOT_OPEN" };
  const allowed = await clinician(viewer, stay.patientId, false);
  if (!allowed.ok) return allowed;
  if (stay.wardId === input.wardId && stay.bedId === input.bedId) return { ok: false, error: "SAME_PLACE" };
  const ward = await db.ward.findUnique({ where: { id: input.wardId }, select: { department: true, closedAt: true } });
  if (!ward) return { ok: false, error: "NO_WARD" };
  if (ward.closedAt) return { ok: false, error: "WARD_CLOSED" };
  if (!moveAllowed(allowed.role, stay.ward.department, ward.department)) return { ok: false, error: "OTHER_DEPARTMENT" };
  try {
    const careId = await db.$transaction(async (tx) => {
      // Only if nobody moved the patient a moment ago.
      const { count } = await tx.hospitalStay.updateMany({
        where: { id: input.stayId, status: "admitted", wardId: stay.wardId, bedId: stay.bedId },
        data: { wardId: input.wardId, bedId: input.bedId },
      });
      if (count !== 1) throw new Changed();
      await tx.stayMove.create({ data: { stayId: input.stayId, wardId: input.wardId, bedId: input.bedId, movedById: viewer.id, movedRole: allowed.role } });
      return ward.department === stay.ward.department ? null : openDepartmentCare(tx, stay.patientId, ward.department, viewer.id);
    });
    await audit({
      action: "stay.moved",
      actorId: viewer.id,
      actorRole: allowed.role,
      targetType: "patient",
      targetId: stay.patientId,
      details: { stayId: input.stayId, wardId: input.wardId, basis: allowed.access.basis },
    });
    if (careId) {
      await audit({ action: "patient.department_care_started", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: stay.patientId, details: { careId, department: ward.department, stayId: input.stayId } });
    }
    return { ok: true, patientId: stay.patientId };
  } catch (error) {
    if (error instanceof Changed) return { ok: false, error: "CHANGED" };
    const refusal = dbRefusal(error);
    if (refusal) return { ok: false, error: refusal };
    throw error;
  }
}

class Changed extends Error {}

/**
 * A doctor discharges the patient. With `endCare`, the ward's department also stops caring for
 * the patient (they leave its patient list); leave it when the department still follows them up.
 */
export async function dischargeStay(viewer: Viewer, input: { stayId: string; destination: Destination; endCare: boolean }): Promise<StayResult<{ patientId: string }>> {
  const stay = await openStay(input.stayId);
  if (!stay) return { ok: false, error: "NOT_OPEN" };
  const allowed = await clinician(viewer, stay.patientId, true);
  if (!allowed.ok) return allowed;
  const now = new Date();
  const ended = await getDb().$transaction(async (tx) => {
    const { count } = await tx.hospitalStay.updateMany({
      where: { id: input.stayId, status: "admitted" },
      data: { status: "discharged", dischargedAt: now, dischargedById: viewer.id, destination: input.destination },
    });
    if (count !== 1) return null;
    if (!input.endCare) return 0;
    return (
      await tx.departmentCare.updateMany({ where: { patientId: stay.patientId, department: stay.ward.department, endedAt: null }, data: { endedAt: now, endedById: viewer.id } })
    ).count;
  });
  if (ended === null) return { ok: false, error: "CHANGED" };
  await audit({
    action: "stay.discharged",
    actorId: viewer.id,
    actorRole: allowed.role,
    targetType: "patient",
    targetId: stay.patientId,
    details: { stayId: input.stayId, basis: allowed.access.basis, careEnded: ended > 0 },
  });
  return { ok: true, patientId: stay.patientId };
}

/** A doctor cancels an admission made by mistake. It stays on the record for staff, crossed out; patients do not see it. */
export async function cancelStay(viewer: Viewer, input: { stayId: string; reason: string }): Promise<StayResult<{ patientId: string }>> {
  const stay = await openStay(input.stayId);
  if (!stay) return { ok: false, error: "NOT_OPEN" };
  const allowed = await clinician(viewer, stay.patientId, true);
  if (!allowed.ok) return allowed;
  const { count } = await getDb().hospitalStay.updateMany({
    where: { id: input.stayId, status: "admitted" },
    data: { status: "cancelled", cancelledAt: new Date(), cancelledById: viewer.id, cancelReason: input.reason },
  });
  if (count !== 1) return { ok: false, error: "CHANGED" };
  await audit({ action: "stay.cancelled", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: stay.patientId, details: { stayId: input.stayId, basis: allowed.access.basis } });
  return { ok: true, patientId: stay.patientId };
}
