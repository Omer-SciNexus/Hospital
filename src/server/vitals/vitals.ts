import "server-only";
import { clinicalRoleOf } from "@/config/access";
import { HOSPITAL_TIME_ZONE } from "@/config/booking";
import { CONSCIOUSNESS, NEWS_BANDS, REVIEW_BANDS, VITALS_SHOWN, type Consciousness, type NewsBand } from "@/config/vitals";
import { formatDay, formatTime } from "@/lib/booking/time";
import { measuredAt, needsReview, news2, type VitalsValues } from "@/lib/vitals/rules";
import { audit } from "../audit";
import { getDb } from "../db";
import { hospitalTime } from "../hospital-time";
import { getPatientAccess, type Viewer } from "../patients/access";

/* ------------------------------------------------------------------ shown to people */

/** One set of vital signs as patients and family members see it (no warning score). */
export interface PatientVitals {
  id: string;
  /** ISO time, for the charts. */
  at: string;
  /** "Wednesday 16 December 2026 at 10:05" in hospital time. */
  when: string;
  /** "16 Dec 10:05", for chart labels. */
  short: string;
  respRate: number | null;
  spo2: number | null;
  onOxygen: boolean;
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  consciousness: Consciousness | null;
  consciousnessLabel: string | null;
  temperature: number | null;
  weightKg: number | null;
  painScore: number | null;
  note: string;
  recordedBy: string;
  /** When it was typed in, if that was clearly later than the measurement. */
  typedInLater: string | null;
  enteredInError: { when: string; by: string; reason: string } | null;
}

/** Staff also see the NEWS2 score and the review. */
export interface StaffVitals extends PatientVitals {
  news2: number | null;
  band: NewsBand | null;
  bandLabel: string | null;
  needsReview: boolean;
  reviewed: { when: string; by: string; note: string } | null;
}

const person = { select: { name: true, doctorProfile: { select: { displayName: true } } } } as const;
type Person = { name: string; doctorProfile: { displayName: string } | null } | null;
const nameOf = (p: Person) => (p ? (p.doctorProfile?.displayName ?? p.name) : "a former staff member");
const ROLE_WORD: Record<string, string> = { doctor: "doctor", nurse: "nurse" };

const vitalsSelect = {
  id: true,
  measuredAt: true,
  createdAt: true,
  recordedRole: true,
  recordedBy: person,
  respRate: true,
  spo2: true,
  onOxygen: true,
  systolic: true,
  diastolic: true,
  pulse: true,
  consciousness: true,
  temperature: true,
  weightKg: true,
  painScore: true,
  note: true,
  news2: true,
  news2Band: true,
  status: true,
  errorAt: true,
  errorBy: person,
  errorReason: true,
  reviewedAt: true,
  reviewedBy: person,
  reviewNote: true,
} as const;

type Row = {
  id: string;
  measuredAt: Date;
  createdAt: Date;
  recordedRole: string;
  recordedBy: Person;
  respRate: number | null;
  spo2: number | null;
  onOxygen: boolean;
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  consciousness: string | null;
  temperature: { toString(): string } | null;
  weightKg: { toString(): string } | null;
  painScore: number | null;
  note: string;
  news2: number | null;
  news2Band: string | null;
  status: string;
  errorAt: Date | null;
  errorBy: Person;
  errorReason: string;
  reviewedAt: Date | null;
  reviewedBy: Person;
  reviewNote: string;
};

const decimal = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));
const shortTime = (d: Date) => `${formatDay(d, HOSPITAL_TIME_ZONE, "short").replace(/^\w+ /, "")} ${formatTime(d, HOSPITAL_TIME_ZONE)}`;

function shownForPatient(r: Row): PatientVitals {
  const consciousness = (r.consciousness as Consciousness | null) ?? null;
  return {
    id: r.id,
    at: r.measuredAt.toISOString(),
    when: hospitalTime(r.measuredAt),
    short: shortTime(r.measuredAt),
    respRate: r.respRate,
    spo2: r.spo2,
    onOxygen: r.onOxygen,
    systolic: r.systolic,
    diastolic: r.diastolic,
    pulse: r.pulse,
    consciousness,
    consciousnessLabel: consciousness ? (CONSCIOUSNESS[consciousness] ?? consciousness) : null,
    temperature: decimal(r.temperature),
    weightKg: decimal(r.weightKg),
    painScore: r.painScore,
    note: r.note,
    recordedBy: `${nameOf(r.recordedBy)} (${ROLE_WORD[r.recordedRole] ?? r.recordedRole})`,
    typedInLater: r.createdAt.getTime() - r.measuredAt.getTime() > 15 * 60_000 ? hospitalTime(r.createdAt) : null,
    enteredInError: r.status === "entered_in_error" && r.errorAt ? { when: hospitalTime(r.errorAt), by: nameOf(r.errorBy), reason: r.errorReason } : null,
  };
}

/** Staff also get the warning score and the review. */
function shownForStaff(r: Row): StaffVitals {
  const band = (r.news2Band as NewsBand | null) ?? null;
  return {
    ...shownForPatient(r),
    news2: r.news2,
    band,
    bandLabel: band ? NEWS_BANDS[band].short : null,
    needsReview: r.status === "valid" && needsReview(band) && !r.reviewedAt,
    reviewed: r.reviewedAt ? { when: hospitalTime(r.reviewedAt), by: nameOf(r.reviewedBy), note: r.reviewNote } : null,
  };
}

async function rows(patientId: string, take = VITALS_SHOWN) {
  return getDb().vitalSigns.findMany({ where: { patientId }, select: vitalsSelect, orderBy: [{ measuredAt: "desc" }, { createdAt: "desc" }], take });
}

/** The newest sets on one record, newest first. The caller checks who may see them. */
export async function listVitalsForStaff(patientId: string): Promise<StaffVitals[]> {
  return (await rows(patientId)).map(shownForStaff);
}

/** The same for the patient or a family member: values only. The data download asks for all of them. */
export async function listVitalsForPatient(patientId: string, take = VITALS_SHOWN): Promise<PatientVitals[]> {
  return (await rows(patientId, take)).map(shownForPatient);
}

const toReview = { status: "valid", reviewedAt: null, news2Band: { in: REVIEW_BANDS } } as const;

/** Patients whose warning score needs a doctor, on records the viewer can open (care team or department). */
export async function vitalsToReviewFor(viewer: Viewer) {
  if (!clinicalRoleOf(viewer.roles)) return [];
  const open = { endedAt: null } as const;
  const sets = await getDb().vitalSigns.findMany({
    where: {
      ...toReview,
      patient: {
        OR: [
          { careTeam: { some: { userId: viewer.id, ...open } } },
          ...(viewer.departments.length ? [{ departmentCare: { some: { department: { in: viewer.departments }, ...open } } }] : []),
        ],
      },
    },
    select: { measuredAt: true, news2: true, news2Band: true, patient: { select: { id: true, mrn: true, givenName: true, familyName: true, birthDate: true } } },
    orderBy: { measuredAt: "desc" },
    take: 500,
  });
  // One line per patient: the newest set that needs review, and how many are waiting.
  const byPatient = new Map<string, { patient: (typeof sets)[number]["patient"]; score: number; band: NewsBand; when: string; at: Date; count: number }>();
  for (const s of sets) {
    const seen = byPatient.get(s.patient.id);
    if (seen) seen.count += 1;
    else byPatient.set(s.patient.id, { patient: s.patient, score: s.news2 ?? 0, band: s.news2Band as NewsBand, when: shortTime(s.measuredAt), at: s.measuredAt, count: 1 });
  }
  const order: Record<NewsBand, number> = { high: 0, medium: 1, low_medium: 2, low: 3 };
  return [...byPatient.values()]
    .sort((a, b) => order[a.band] - order[b.band] || b.at.getTime() - a.at.getTime())
    .map((p) => ({ patient: p.patient, score: p.score, band: p.band, bandLabel: NEWS_BANDS[p.band].short, when: p.when, count: p.count }));
}

/* ------------------------------------------------------------------ writing */

export type VitalsError = "NOT_CLINICAL" | "NOT_DOCTOR" | "NO_ACCESS" | "NOT_FOUND" | "NOT_WAITING" | "NOTHING_TO_REVIEW" | "BAD_TIME";
export type VitalsResult<T = object> = ({ ok: true } & T) | { ok: false; error: VitalsError; message?: string };

async function clinicianWithAccess(viewer: Viewer, patientId: string) {
  const role = clinicalRoleOf(viewer.roles);
  if (!role) return { ok: false as const, error: "NOT_CLINICAL" as const };
  const access = await getPatientAccess(viewer, patientId);
  return access ? { ok: true as const, role, access } : { ok: false as const, error: "NO_ACCESS" as const };
}

/** A doctor or nurse with access records a set. Returns the NEWS2 score, so the form can say what to do. */
export async function recordVitals(viewer: Viewer, input: VitalsValues): Promise<VitalsResult<{ score: number | null; band: NewsBand | null }>> {
  const allowed = await clinicianWithAccess(viewer, input.patientId);
  if (!allowed.ok) return allowed;
  const now = new Date();
  const at = measuredAt(input.measuredDay, input.measuredTime, now);
  if (!at.ok) return { ok: false, error: "BAD_TIME", message: at.error };
  const score = news2(input);
  const { id } = await getDb().vitalSigns.create({
    data: {
      patientId: input.patientId,
      measuredAt: at.at,
      createdAt: now,
      recordedById: viewer.id,
      recordedRole: allowed.role,
      respRate: input.respRate,
      spo2: input.spo2,
      onOxygen: input.onOxygen,
      systolic: input.systolic,
      diastolic: input.diastolic,
      pulse: input.pulse,
      consciousness: input.consciousness,
      temperature: input.temperature,
      weightKg: input.weightKg,
      painScore: input.painScore,
      note: input.note,
      news2: score?.score ?? null,
      news2Band: score?.band ?? null,
    },
    select: { id: true },
  });
  // Ids only: the values stay out of the audit trail.
  await audit({ action: "vitals.recorded", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: input.patientId, details: { vitalsId: id, basis: allowed.access.basis } });
  return { ok: true, score: score?.score ?? null, band: score?.band ?? null };
}

/** A doctor or nurse marks a set as entered in error. It stays visible, crossed out, and leaves the charts and the score. */
export async function markVitalsInError(viewer: Viewer, vitalsId: string, reason: string): Promise<VitalsResult<{ patientId: string }>> {
  const db = getDb();
  const set = await db.vitalSigns.findUnique({ where: { id: vitalsId }, select: { patientId: true } });
  if (!set) return { ok: false, error: "NOT_FOUND" };
  const allowed = await clinicianWithAccess(viewer, set.patientId);
  if (!allowed.ok) return allowed;
  const { count } = await db.vitalSigns.updateMany({
    where: { id: vitalsId, status: "valid" },
    data: { status: "entered_in_error", errorAt: new Date(), errorById: viewer.id, errorReason: reason },
  });
  if (count !== 1) return { ok: false, error: "NOT_WAITING" };
  await audit({ action: "vitals.entered_in_error", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: set.patientId, details: { vitalsId, basis: allowed.access.basis } });
  return { ok: true, patientId: set.patientId };
}

/** A doctor has seen the patient's raised score(s): every set waiting for review leaves the list. */
export async function reviewVitals(viewer: Viewer, patientId: string, note: string): Promise<VitalsResult<{ count: number }>> {
  const allowed = await clinicianWithAccess(viewer, patientId);
  if (!allowed.ok) return allowed;
  if (allowed.role !== "doctor") return { ok: false, error: "NOT_DOCTOR" };
  const { count } = await getDb().vitalSigns.updateMany({
    where: { patientId, ...toReview },
    data: { reviewedAt: new Date(), reviewedById: viewer.id, reviewNote: note },
  });
  if (count === 0) return { ok: false, error: "NOTHING_TO_REVIEW" };
  await audit({ action: "vitals.reviewed", actorId: viewer.id, actorRole: allowed.role, targetType: "patient", targetId: patientId, details: { sets: count, basis: allowed.access.basis } });
  return { ok: true, count };
}
