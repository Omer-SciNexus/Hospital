import "server-only";
import { HANDOVER_VIEW_LOG_MINUTES, HANDOVERS_SHOWN } from "@/config/stays";
import { ageOn } from "@/lib/family/rules";
import { hasRole } from "@/config/roles";
import { audit } from "../audit";
import { getDb } from "../db";
import { hospitalTime } from "../hospital-time";
import { getPatientAccess, type Viewer } from "../patients/access";
import { byLabel, dbRefusal, nameOf, patientSelect, person, shortDay, type DbRefusal } from "./shared";

export interface Sbar {
  id: string;
  situation: string;
  background: string;
  assessment: string;
  recommendation: string;
  by: string;
  when: string;
}

export interface HandoverPatient {
  stayId: string;
  patientId: string;
  name: string;
  mrn: string;
  age: number;
  bed: string | null;
  since: string;
  sbar: Sbar | null;
}

export interface HandoverShown {
  id: string;
  ward: string;
  from: string;
  to: string;
  status: "given" | "accepted" | "withdrawn";
  note: string;
  given: string;
  accepted: string | null;
  withdrawn: string | null;
  items: { stayId: string; patientId: string; name: string; bed: string; sbar: Sbar | null }[];
}

const sbarSelect = { id: true, situation: true, background: true, assessment: true, recommendation: true, createdAt: true, author: person } as const;
type SbarRow = { id: string; situation: string; background: string; assessment: string; recommendation: string; createdAt: Date; author: Parameters<typeof nameOf>[0] };
const sbarShown = (s: SbarRow | null): Sbar | null =>
  s ? { id: s.id, situation: s.situation, background: s.background, assessment: s.assessment, recommendation: s.recommendation, by: nameOf(s.author), when: hospitalTime(s.createdAt) } : null;

const handoverSelect = {
  id: true,
  status: true,
  note: true,
  givenAt: true,
  acceptedAt: true,
  withdrawnAt: true,
  ward: { select: { name: true } },
  from: person,
  to: person,
  items: { select: { stayId: true, bedLabel: true, sbar: { select: sbarSelect }, stay: { select: { patient: { select: { id: true, givenName: true, familyName: true } } } } } },
} as const;

type HandoverRow = {
  id: string;
  status: string;
  note: string;
  givenAt: Date;
  acceptedAt: Date | null;
  withdrawnAt: Date | null;
  ward: { name: string };
  from: Parameters<typeof nameOf>[0];
  to: Parameters<typeof nameOf>[0];
  items: { stayId: string; bedLabel: string; sbar: SbarRow | null; stay: { patient: { id: string; givenName: string; familyName: string } } }[];
};

function handoverShown(h: HandoverRow): HandoverShown {
  return {
    id: h.id,
    ward: h.ward.name,
    from: nameOf(h.from),
    to: nameOf(h.to),
    status: h.status as HandoverShown["status"],
    note: h.note,
    given: hospitalTime(h.givenAt),
    accepted: h.acceptedAt ? hospitalTime(h.acceptedAt) : null,
    withdrawn: h.withdrawnAt ? hospitalTime(h.withdrawnAt) : null,
    items: h.items
      .map((i) => ({ stayId: i.stayId, patientId: i.stay.patient.id, name: `${i.stay.patient.givenName} ${i.stay.patient.familyName}`, bed: i.bedLabel, sbar: sbarShown(i.sbar) }))
      .sort((a, b) => byLabel({ label: a.bed || "￿" }, { label: b.bed || "￿" })),
  };
}

const isNurse = (viewer: Viewer) => hasRole(viewer.roles, "nurse");

/** Wards a nurse can hand over: open wards of their departments. */
export async function handoverWards(viewer: Viewer) {
  if (!isNurse(viewer) || viewer.departments.length === 0) return [];
  return getDb().ward.findMany({ where: { department: { in: viewer.departments }, closedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

/** Handovers given to the viewer that wait for their confirmation, in any ward. */
export async function handoversWaitingFor(viewer: Viewer): Promise<HandoverShown[]> {
  if (!isNurse(viewer)) return [];
  const rows = await getDb().handover.findMany({ where: { toId: viewer.id, status: "given" }, select: handoverSelect, orderBy: { givenAt: "asc" } });
  return rows.map(handoverShown);
}

export async function countHandoversWaiting(viewer: Viewer) {
  if (!isNurse(viewer)) return 0;
  return getDb().handover.count({ where: { toId: viewer.id, status: "given" } });
}

/**
 * Everything the handover page shows for one ward: the patients with their current SBAR,
 * my open handover, the nurses who can take over, and the last handovers.
 * Showing every patient's SBAR counts as looking at their record: logged once per half hour.
 */
export async function handoverPage(viewer: Viewer, wardId: string) {
  if (!isNurse(viewer)) return null;
  const db = getDb();
  const ward = await db.ward.findFirst({ where: { id: wardId, department: { in: viewer.departments }, closedAt: null }, select: { id: true, name: true, department: true } });
  if (!ward) return null;
  const [stays, mine, history, nurses] = await Promise.all([
    db.hospitalStay.findMany({
      where: { wardId, status: "admitted" },
      select: { id: true, admittedAt: true, bed: { select: { label: true } }, patient: patientSelect, sbarNotes: { select: sbarSelect, orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    db.handover.findFirst({ where: { wardId, fromId: viewer.id, status: "given" }, select: handoverSelect }),
    db.handover.findMany({ where: { wardId }, select: handoverSelect, orderBy: { givenAt: "desc" }, take: HANDOVERS_SHOWN }),
    db.user.findMany({
      where: { roles: { has: "nurse" }, departments: { has: ward.department }, disabledAt: null, id: { not: viewer.id } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 200,
    }),
  ]);
  const now = new Date();
  const patients: HandoverPatient[] = stays
    .map((s) => ({
      stayId: s.id,
      patientId: s.patient.id,
      name: `${s.patient.givenName} ${s.patient.familyName}`,
      mrn: s.patient.mrn,
      age: ageOn(s.patient.birthDate, now),
      bed: s.bed?.label ?? null,
      since: shortDay(s.admittedAt),
      sbar: sbarShown(s.sbarNotes[0] ?? null),
    }))
    .sort((a, b) => byLabel({ label: a.bed ?? "￿" }, { label: b.bed ?? "￿" }));
  await logHandoverViews(viewer, ward.department, patients.map((p) => p.patientId));
  return {
    ward: { id: ward.id, name: ward.name },
    patients,
    mine: mine ? handoverShown(mine) : null,
    history: history.map(handoverShown),
    nurses,
  };
}

/** One "record viewed" row per patient, at most once per HANDOVER_VIEW_LOG_MINUTES. */
export async function logHandoverViews(viewer: Viewer, department: string, patientIds: string[]) {
  if (patientIds.length === 0) return;
  const db = getDb();
  const since = new Date(Date.now() - HANDOVER_VIEW_LOG_MINUTES * 60_000);
  const recent = await db.auditEvent.findMany({
    where: { action: "patient.record_viewed", actorId: viewer.id, targetId: { in: patientIds }, at: { gte: since }, details: { path: ["basis"], equals: "handover" } },
    select: { targetId: true },
  });
  const logged = new Set(recent.map((r) => r.targetId));
  for (const patientId of new Set(patientIds)) {
    if (logged.has(patientId)) continue;
    await audit({ action: "patient.record_viewed", actorId: viewer.id, actorRole: "nurse", targetType: "patient", targetId: patientId, details: { basis: "handover", departments: department } });
  }
}

/* ------------------------------------------------------------------ writing */

export type HandoverError = "NOT_NURSE" | "NO_ACCESS" | "NOT_OPEN" | "NO_WARD" | "BAD_NURSE" | "CHANGED" | DbRefusal;
export type HandoverResult<T = object> = ({ ok: true } & T) | { ok: false; error: HandoverError };

/** A nurse saves a new version of a patient's SBAR. The old versions stay (and handovers keep theirs). */
export async function saveSbar(
  viewer: Viewer,
  input: { stayId: string; situation: string; background: string; assessment: string; recommendation: string },
): Promise<HandoverResult<{ patientId: string }>> {
  if (!isNurse(viewer)) return { ok: false, error: "NOT_NURSE" };
  const db = getDb();
  const stay = await db.hospitalStay.findFirst({ where: { id: input.stayId, status: "admitted" }, select: { patientId: true } });
  if (!stay) return { ok: false, error: "NOT_OPEN" };
  const access = await getPatientAccess(viewer, stay.patientId);
  if (!access) return { ok: false, error: "NO_ACCESS" };
  const { stayId, ...parts } = input;
  const sbar = await db.sbarNote.create({ data: { stayId, ...parts, authorId: viewer.id }, select: { id: true } });
  await audit({ action: "sbar.saved", actorId: viewer.id, actorRole: "nurse", targetType: "patient", targetId: stay.patientId, details: { stayId, sbarId: sbar.id, basis: access.basis } });
  return { ok: true, patientId: stay.patientId };
}

/** The outgoing nurse hands the whole ward to a nurse of the same department, with every patient's current SBAR. */
export async function giveHandover(viewer: Viewer, input: { wardId: string; toId: string; note: string }): Promise<HandoverResult<{ handoverId: string }>> {
  if (!isNurse(viewer)) return { ok: false, error: "NOT_NURSE" };
  const db = getDb();
  const ward = await db.ward.findFirst({ where: { id: input.wardId, department: { in: viewer.departments }, closedAt: null }, select: { department: true } });
  if (!ward) return { ok: false, error: "NO_WARD" };
  if (input.toId === viewer.id) return { ok: false, error: "BAD_NURSE" };
  const to = await db.user.findFirst({ where: { id: input.toId, roles: { has: "nurse" }, departments: { has: ward.department }, disabledAt: null }, select: { id: true } });
  if (!to) return { ok: false, error: "BAD_NURSE" };
  try {
    const { id, count } = await db.$transaction(async (tx) => {
      const handover = await tx.handover.create({ data: { wardId: input.wardId, fromId: viewer.id, toId: to.id, note: input.note }, select: { id: true } });
      const stays = await tx.hospitalStay.findMany({
        where: { wardId: input.wardId, status: "admitted" },
        select: { id: true, bed: { select: { label: true } }, sbarNotes: { select: { id: true }, orderBy: { createdAt: "desc" }, take: 1 } },
      });
      if (stays.length) {
        await tx.handoverItem.createMany({ data: stays.map((s) => ({ handoverId: handover.id, stayId: s.id, sbarId: s.sbarNotes[0]?.id ?? null, bedLabel: s.bed?.label ?? "" })) });
      }
      return { id: handover.id, count: stays.length };
    });
    await audit({ action: "handover.given", actorId: viewer.id, actorRole: "nurse", targetType: "ward", targetId: input.wardId, details: { handoverId: id, toId: to.id, patients: count } });
    return { ok: true, handoverId: id };
  } catch (error) {
    const refusal = dbRefusal(error);
    if (refusal) return { ok: false, error: refusal };
    throw error;
  }
}

/** The incoming nurse confirms they received the handover. */
export async function acceptHandover(viewer: Viewer, handoverId: string): Promise<HandoverResult> {
  if (!isNurse(viewer)) return { ok: false, error: "NOT_NURSE" };
  const db = getDb();
  const handover = await db.handover.findFirst({ where: { id: handoverId, toId: viewer.id }, select: { wardId: true } });
  if (!handover) return { ok: false, error: "NOT_OPEN" };
  const { count } = await db.handover.updateMany({ where: { id: handoverId, toId: viewer.id, status: "given" }, data: { status: "accepted", acceptedAt: new Date() } });
  if (count !== 1) return { ok: false, error: "CHANGED" };
  await audit({ action: "handover.accepted", actorId: viewer.id, actorRole: "nurse", targetType: "ward", targetId: handover.wardId, details: { handoverId } });
  return { ok: true };
}

/** The outgoing nurse takes back a handover nobody confirmed yet (for example, the wrong nurse). */
export async function withdrawHandover(viewer: Viewer, handoverId: string): Promise<HandoverResult> {
  if (!isNurse(viewer)) return { ok: false, error: "NOT_NURSE" };
  const db = getDb();
  const handover = await db.handover.findFirst({ where: { id: handoverId, fromId: viewer.id }, select: { wardId: true } });
  if (!handover) return { ok: false, error: "NOT_OPEN" };
  const { count } = await db.handover.updateMany({ where: { id: handoverId, fromId: viewer.id, status: "given" }, data: { status: "withdrawn", withdrawnAt: new Date() } });
  if (count !== 1) return { ok: false, error: "CHANGED" };
  await audit({ action: "handover.withdrawn", actorId: viewer.id, actorRole: "nurse", targetType: "ward", targetId: handover.wardId, details: { handoverId } });
  return { ok: true };
}
