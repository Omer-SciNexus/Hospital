import "server-only";
import { clinicalRoleOf } from "@/config/access";
import { departmentsBySlug } from "@/config/departments";
import { FILL_STATUSES, medicinesByCode, RX_STATUSES, type FillStatus, type RxStatus } from "@/config/medicines";
import { allergiesMatching } from "@/lib/allergies/rules";
import { repeatProblem, repeatsLeft, type PrescribeInput } from "@/lib/prescriptions/rules";
import { activeAllergies, warningText, type ActiveAllergy } from "../allergies/allergies";
import { audit } from "../audit";
import { getDb } from "../db";
import { hospitalTime } from "../hospital-time";
import { getPatientAccess, type Viewer } from "../patients/access";

const DAY_MS = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ shown to people */

export interface ShownFill {
  id: string;
  kind: "first" | "repeat";
  status: FillStatus;
  statusLabel: string;
  when: string;
  requestedBy: string | null;
  decided: string | null;
  declineReason: string;
  handled: string | null;
  pharmacyReason: string;
  /** Repeat approved although the medicine matches an allergy: why (staff only). */
  allergyOverride: string;
}

export interface ShownPrescription {
  id: string;
  medicine: string;
  form: string;
  dose: string;
  amount: string;
  reason: string;
  pharmacyNote: string;
  prescribedBy: string;
  prescribed: string;
  department: string | null;
  status: RxStatus;
  statusLabel: string;
  stopped: string | null;
  stopReason: string;
  repeatsAllowed: number;
  repeatsLeft: number;
  /** Why a repeat cannot be asked for now, or null when it can. */
  repeatProblem: string | null;
  fills: ShownFill[];
  /** Staff only: allergies on the record now that this medicine may cause a reaction to. */
  allergyWarning: string[];
  /** Staff only: matching allergies the prescribing doctor gave no reason for (approving a repeat needs one). */
  allergyNeedsReason: boolean;
  /** Staff only: why it was prescribed although it matched an allergy. */
  allergyOverride: string;
}

const person = { select: { name: true, doctorProfile: { select: { displayName: true } } } } as const;
type Person = { name: string; doctorProfile: { displayName: string } | null } | null;
const nameOf = (p: Person) => (p ? (p.doctorProfile?.displayName ?? p.name) : "A former staff member");

const rxSelect = {
  id: true,
  patientId: true,
  medicineCode: true,
  medicineName: true,
  strength: true,
  form: true,
  unit: true,
  dose: true,
  quantity: true,
  repeatsAllowed: true,
  reason: true,
  pharmacyNote: true,
  department: true,
  createdAt: true,
  status: true,
  stoppedAt: true,
  stopReason: true,
  allergyOverride: true,
  allergyOverrideFor: true,
  prescribedById: true,
  prescribedBy: person,
  fills: {
    select: {
      id: true,
      kind: true,
      status: true,
      createdAt: true,
      requestedRole: true,
      requestedBy: { select: { name: true } },
      decidedAt: true,
      declineReason: true,
      handledAt: true,
      pharmacyReason: true,
      allergyOverride: true,
    },
    orderBy: { createdAt: "desc" },
  },
} as const;

type RxRow = {
  id: string;
  medicineCode: string;
  medicineName: string;
  strength: string;
  form: string;
  unit: string;
  dose: string;
  quantity: number;
  repeatsAllowed: number;
  reason: string;
  pharmacyNote: string;
  department: string | null;
  createdAt: Date;
  status: string;
  stoppedAt: Date | null;
  stopReason: string;
  allergyOverride: string;
  allergyOverrideFor: string[];
  prescribedBy: Person;
  fills: {
    id: string;
    kind: string;
    status: string;
    createdAt: Date;
    requestedRole: string | null;
    requestedBy: { name: string } | null;
    decidedAt: Date | null;
    declineReason: string;
    handledAt: Date | null;
    pharmacyReason: string;
    allergyOverride: string;
  }[];
};

/** The allergies on the record this medicine matches, and those the prescribing doctor gave no reason for. */
function allergyCheck(rx: { medicineCode: string; allergyOverrideFor: string[] }, allergies: ActiveAllergy[]) {
  const matches = allergiesMatching(rx.medicineCode, allergies);
  return { matches, unexplained: matches.filter((a) => !rx.allergyOverrideFor.includes(a.id)) };
}

/** `allergies` are the patient's current ones; staff see warnings about them. */
function shown(rx: RxRow, allergies: ActiveAllergy[] = []): ShownPrescription {
  const status = rx.status as RxStatus;
  const check = allergyCheck(rx, allergies);
  return {
    id: rx.id,
    medicine: `${rx.medicineName} ${rx.strength}`,
    form: rx.form,
    dose: rx.dose,
    amount: `${rx.quantity} ${rx.unit}`,
    reason: rx.reason,
    pharmacyNote: rx.pharmacyNote,
    prescribedBy: nameOf(rx.prescribedBy),
    prescribed: hospitalTime(rx.createdAt),
    department: rx.department ? (departmentsBySlug[rx.department]?.name ?? rx.department) : null,
    status,
    statusLabel: RX_STATUSES[status] ?? rx.status,
    stopped: rx.stoppedAt ? hospitalTime(rx.stoppedAt) : null,
    stopReason: rx.stopReason,
    repeatsAllowed: rx.repeatsAllowed,
    repeatsLeft: repeatsLeft(rx.repeatsAllowed, rx.fills),
    repeatProblem: repeatProblem(rx),
    fills: rx.fills.map((f) => ({
      id: f.id,
      kind: f.kind as ShownFill["kind"],
      status: f.status as FillStatus,
      statusLabel: FILL_STATUSES[f.status as FillStatus] ?? f.status,
      when: hospitalTime(f.createdAt),
      requestedBy: f.kind === "repeat" ? (f.requestedRole === "family" ? `${f.requestedBy?.name ?? "A family member"} (family member)` : "The patient") : null,
      decided: f.decidedAt ? hospitalTime(f.decidedAt) : null,
      declineReason: f.declineReason,
      handled: f.handledAt ? hospitalTime(f.handledAt) : null,
      pharmacyReason: f.pharmacyReason,
      allergyOverride: f.allergyOverride,
    })),
    allergyWarning: check.matches.map(warningText),
    allergyNeedsReason: check.unexplained.length > 0,
    allergyOverride: rx.allergyOverride,
  };
}

/** What patients and family members see: no pharmacy note and no staff allergy notes (their allergies are on their record page). */
function forPatient(rx: ShownPrescription): ShownPrescription {
  return { ...rx, pharmacyNote: "", allergyWarning: [], allergyNeedsReason: false, allergyOverride: "", fills: rx.fills.map((f) => ({ ...f, allergyOverride: "" })) };
}

/* ------------------------------------------------------------------ reading */

/** Active first, then stopped; newest first within each. */
const order = (list: ShownPrescription[]) => [...list.filter((p) => p.status === "active"), ...list.filter((p) => p.status !== "active")];

/** Doctors and nurses with access to the record. The caller checks access. */
export async function listPrescriptionsForStaff(patientId: string) {
  const [rows, allergies] = await Promise.all([
    getDb().prescription.findMany({ where: { patientId }, select: rxSelect, orderBy: { createdAt: "desc" }, take: 300 }),
    activeAllergies([patientId]),
  ]);
  return order(rows.map((r) => shown(r, allergies.get(patientId))));
}

/** The patient and their family members. The pharmacy note is for the pharmacy only. */
export async function listPrescriptionsForPatient(patientId: string) {
  const rows = await getDb().prescription.findMany({ where: { patientId }, select: rxSelect, orderBy: { createdAt: "desc" }, take: 500 });
  return order(rows.map((r) => forPatient(shown(r))));
}

/** Repeat requests waiting for a doctor, on records the viewer can open (prescribed by them, care team or department). */
export async function repeatRequestsFor(viewer: Viewer) {
  const open = { endedAt: null } as const;
  const rows = await getDb().prescriptionFill.findMany({
    where: {
      status: "requested",
      prescription: {
        OR: [
          { prescribedById: viewer.id },
          { patient: { careTeam: { some: { userId: viewer.id, ...open } } } },
          ...(viewer.departments.length ? [{ patient: { departmentCare: { some: { department: { in: viewer.departments }, ...open } } } }] : []),
        ],
      },
    },
    select: { id: true, prescription: { select: { ...rxSelect, patient: { select: { id: true, givenName: true, familyName: true, mrn: true } } } } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  const allergies = await activeAllergies([...new Set(rows.map((f) => f.prescription.patientId))]);
  return rows.map((f) => ({
    fillId: f.id,
    prescription: shown(f.prescription, allergies.get(f.prescription.patientId)),
    patient: { id: f.prescription.patient.id, name: `${f.prescription.patient.givenName} ${f.prescription.patient.familyName}`, mrn: f.prescription.patient.mrn },
  }));
}

export type PharmacyRow = {
  fillId: string;
  kind: "first" | "repeat";
  status: FillStatus;
  patient: { name: string; birthDate: string; mrn: string };
  medicine: string;
  amount: string;
  since: string;
  handled: string | null;
};

/** The pharmacy's list: hand-outs waiting (oldest first), and what this person handled in the last week. */
export async function pharmacyQueue(pharmacistId: string): Promise<{ open: PharmacyRow[]; done: PharmacyRow[] }> {
  const db = getDb();
  const select = {
    id: true,
    kind: true,
    status: true,
    createdAt: true,
    decidedAt: true,
    handledAt: true,
    prescription: { select: { medicineName: true, strength: true, quantity: true, unit: true, patient: { select: { givenName: true, familyName: true, birthDate: true, mrn: true } } } },
  } as const;
  const [open, done] = await Promise.all([
    db.prescriptionFill.findMany({ where: { status: "to_dispense" }, select, orderBy: { createdAt: "asc" }, take: 300 }),
    db.prescriptionFill.findMany({ where: { handledById: pharmacistId, handledAt: { gte: new Date(Date.now() - 7 * DAY_MS) } }, select, orderBy: { handledAt: "desc" }, take: 100 }),
  ]);
  const row = (f: (typeof open)[number]): PharmacyRow => ({
    fillId: f.id,
    kind: f.kind as PharmacyRow["kind"],
    status: f.status as FillStatus,
    patient: {
      name: `${f.prescription.patient.givenName} ${f.prescription.patient.familyName}`,
      birthDate: f.prescription.patient.birthDate.toISOString().slice(0, 10),
      mrn: f.prescription.patient.mrn,
    },
    medicine: `${f.prescription.medicineName} ${f.prescription.strength}`,
    amount: `${f.prescription.quantity} ${f.prescription.unit}`,
    since: hospitalTime(f.decidedAt ?? f.createdAt),
    handled: f.handledAt ? hospitalTime(f.handledAt) : null,
  });
  return { open: open.map(row), done: done.map(row) };
}

/** One hand-out for the pharmacist, with the prescription and its history. Opening it is logged as a look at the record. */
export async function fillForPharmacy(pharmacistId: string, fillId: string) {
  const fill = await getDb().prescriptionFill.findUnique({
    where: { id: fillId },
    select: {
      id: true,
      status: true,
      kind: true,
      prescription: { select: { ...rxSelect, patient: { select: { givenName: true, familyName: true, birthDate: true, mrn: true } } } },
    },
  });
  if (!fill) return null;
  await audit({
    action: "patient.record_viewed",
    actorId: pharmacistId,
    actorRole: "pharmacist",
    targetType: "patient",
    targetId: fill.prescription.patientId,
    details: { basis: "prescription", fillId: fill.id },
  });
  const p = fill.prescription.patient;
  const allergies = (await activeAllergies([fill.prescription.patientId])).get(fill.prescription.patientId) ?? [];
  return {
    fill: { id: fill.id, status: fill.status as FillStatus, kind: fill.kind as ShownFill["kind"] },
    prescription: shown(fill.prescription, allergies),
    /** All the patient's current allergies, for the pharmacist to check too. */
    allergies: allergies.map(warningText),
    patient: { name: `${p.givenName} ${p.familyName}`, birthDate: p.birthDate.toISOString().slice(0, 10), mrn: p.mrn },
  };
}

/* ------------------------------------------------------------------ writing */

export type RxError = "NOT_DOCTOR" | "NO_ACCESS" | "DEPARTMENT" | "NOT_FOUND" | "NOT_ACTIVE" | "NO_REPEAT" | "NOT_WAITING" | "ALLERGY";

/** Refuses until the doctor writes why, when the medicine matches allergies on the record. */
function allergyRefusal(matches: ActiveAllergy[], what: string) {
  const list = matches.map(warningText).join("; ");
  return { ok: false as const, error: "ALLERGY" as const, message: `This medicine matches an allergy on the record: ${list}. To ${what} anyway, write why.` };
}
type Tell = { name: string; email: string };
export type RxResult<T = object> = ({ ok: true } & T) | { ok: false; error: RxError; message?: string };

/** The account linked to the record, if it can get email. */
async function patientToTell(patientId: string): Promise<Tell | null> {
  const record = await getDb().patient.findUnique({
    where: { id: patientId },
    select: { user: { select: { name: true, email: true, emailVerified: true, deletionRequestedAt: true } } },
  });
  const user = record?.user;
  return user && user.emailVerified && !user.deletionRequestedAt ? { name: user.name, email: user.email } : null;
}

async function doctorWithAccess(viewer: Viewer, patientId: string) {
  if (clinicalRoleOf(viewer.roles) !== "doctor") return { ok: false as const, error: "NOT_DOCTOR" as const };
  const access = await getPatientAccess(viewer, patientId);
  return access ? { ok: true as const, access } : { ok: false as const, error: "NO_ACCESS" as const };
}

/** A doctor with access to the record prescribes. The first hand-out goes to the pharmacy at once. */
export async function prescribe(viewer: Viewer, input: Required<Omit<PrescribeInput, "department">> & { department?: string; quantity: number; repeatsAllowed: number }): Promise<RxResult<{ id: string }>> {
  const allowed = await doctorWithAccess(viewer, input.patientId);
  if (!allowed.ok) return allowed;
  if (input.department && !viewer.departments.includes(input.department)) return { ok: false, error: "DEPARTMENT" };
  const medicine = medicinesByCode[input.medicine];
  if (!medicine) return { ok: false, error: "NOT_FOUND" };
  // Allergies reported or on the record that this medicine matches: only with the doctor's reason.
  const matches = allergiesMatching(medicine.code, (await activeAllergies([input.patientId])).get(input.patientId) ?? []);
  if (matches.length > 0 && !input.allergyOverride) return allergyRefusal(matches, "prescribe it");

  const db = getDb();
  const rx = await db.$transaction(async (tx) => {
    const created = await tx.prescription.create({
      data: {
        patientId: input.patientId,
        medicineCode: medicine.code,
        medicineName: medicine.name,
        strength: medicine.strength,
        form: medicine.form,
        unit: medicine.unit,
        dose: input.dose,
        quantity: input.quantity,
        repeatsAllowed: input.repeatsAllowed,
        reason: input.reason,
        pharmacyNote: input.pharmacyNote,
        allergyOverride: matches.length > 0 ? input.allergyOverride : "",
        allergyOverrideFor: matches.map((a) => a.id),
        department: input.department || viewer.departments[0] || null,
        prescribedById: viewer.id,
      },
      select: { id: true },
    });
    await tx.prescriptionFill.create({ data: { prescriptionId: created.id, kind: "first", status: "to_dispense" } });
    return created;
  });
  // Ids only: which medicine is a health detail and stays out of the audit trail.
  await audit({ action: "rx.prescribed", actorId: viewer.id, actorRole: "doctor", targetType: "patient", targetId: input.patientId, details: { prescriptionId: rx.id, basis: allowed.access.basis } });
  return { ok: true, id: rx.id };
}

/** A doctor stops a medicine. Open hand-outs are cancelled with it. */
export async function stopPrescription(viewer: Viewer, prescriptionId: string, reason: string): Promise<RxResult<{ patientId: string }>> {
  const db = getDb();
  const rx = await db.prescription.findUnique({ where: { id: prescriptionId }, select: { patientId: true } });
  if (!rx) return { ok: false, error: "NOT_FOUND" };
  const allowed = await doctorWithAccess(viewer, rx.patientId);
  if (!allowed.ok) return allowed;
  const stopped = await db.$transaction(async (tx) => {
    await tx.prescriptionFill.updateMany({ where: { prescriptionId, status: { in: ["requested", "to_dispense"] } }, data: { status: "cancelled" } });
    const { count } = await tx.prescription.updateMany({
      where: { id: prescriptionId, status: "active" },
      data: { status: "stopped", stoppedAt: new Date(), stoppedById: viewer.id, stopReason: reason },
    });
    return count === 1;
  });
  if (!stopped) return { ok: false, error: "NOT_ACTIVE" };
  await audit({ action: "rx.stopped", actorId: viewer.id, actorRole: "doctor", targetType: "patient", targetId: rx.patientId, details: { prescriptionId } });
  return { ok: true, patientId: rx.patientId };
}

/**
 * The patient (or a family member who may act) asks for a repeat. The database checks the
 * same rules again (repeats left, one open hand-out), also for two requests at once.
 * Returns the prescribing doctor to tell, if they still work here.
 */
export async function requestRepeat(
  by: { kind: "patient" | "family"; userId: string; patientId: string; accessId?: string },
  prescriptionId: string,
): Promise<RxResult<{ tell: Tell | null }>> {
  const db = getDb();
  const rx = await db.prescription.findFirst({
    where: { id: prescriptionId, patientId: by.patientId },
    select: { status: true, repeatsAllowed: true, fills: { select: { kind: true, status: true } }, prescribedBy: { select: { name: true, email: true, roles: true, disabledAt: true } } },
  });
  if (!rx) return { ok: false, error: "NOT_FOUND" };
  const problem = repeatProblem(rx);
  if (problem) return { ok: false, error: "NO_REPEAT", message: problem };
  let fillId: string;
  try {
    fillId = (await db.prescriptionFill.create({ data: { prescriptionId, kind: "repeat", status: "requested", requestedById: by.userId, requestedRole: by.kind }, select: { id: true } })).id;
  } catch {
    // Two requests at the same moment, or the prescription changed: the database said no.
    return { ok: false, error: "NO_REPEAT", message: "You cannot ask for a repeat right now. Reload the page." };
  }
  await audit({
    action: "rx.repeat_requested",
    actorId: by.userId,
    actorRole: by.kind,
    targetType: "patient",
    targetId: by.patientId,
    details: { prescriptionId, fillId, ...(by.accessId ? { accessId: by.accessId } : {}) },
  });
  const doctor = rx.prescribedBy;
  return { ok: true, tell: doctor && !doctor.disabledAt && doctor.roles.includes("doctor") ? { name: doctor.name, email: doctor.email } : null };
}

/** A doctor with access approves a repeat (it goes to the pharmacy) or declines it with a reason. */
export async function decideRepeat(
  viewer: Viewer,
  fillId: string,
  approve: boolean,
  reason: string,
  allergyOverride = "",
): Promise<RxResult<{ patientId: string; tell: Tell[] }>> {
  const db = getDb();
  const fill = await db.prescriptionFill.findUnique({
    where: { id: fillId },
    select: { prescription: { select: { patientId: true, medicineCode: true, allergyOverrideFor: true } }, requestedBy: { select: { name: true, email: true } } },
  });
  if (!fill) return { ok: false, error: "NOT_FOUND" };
  const patientId = fill.prescription.patientId;
  const allowed = await doctorWithAccess(viewer, patientId);
  if (!allowed.ok) return allowed;
  // An allergy may have been added since the medicine was prescribed: approving then needs a reason too.
  const { unexplained } = allergyCheck(fill.prescription, (await activeAllergies([patientId])).get(patientId) ?? []);
  if (approve && unexplained.length > 0 && !allergyOverride) return allergyRefusal(unexplained, "approve the repeat");
  const { count } = await db.prescriptionFill.updateMany({
    where: { id: fillId, status: "requested" },
    data: approve
      ? { status: "to_dispense", decidedAt: new Date(), decidedById: viewer.id, allergyOverride: unexplained.length > 0 ? allergyOverride : "" }
      : { status: "declined", decidedAt: new Date(), decidedById: viewer.id, declineReason: reason },
  });
  if (count !== 1) return { ok: false, error: "NOT_WAITING" };
  await audit({
    action: approve ? "rx.repeat_approved" : "rx.repeat_declined",
    actorId: viewer.id,
    actorRole: "doctor",
    targetType: "patient",
    targetId: patientId,
    details: { fillId, basis: allowed.access.basis },
  });
  // The patient, and the family member who asked (if it was one).
  const tell: Tell[] = [];
  const patient = await patientToTell(patientId);
  if (patient) tell.push(patient);
  if (fill.requestedBy && !tell.some((t) => t.email === fill.requestedBy!.email)) tell.push(fill.requestedBy);
  return { ok: true, patientId, tell };
}

/** The pharmacy hands the medicine out, or cannot (with a reason the doctor and patient see). */
export async function handOut(pharmacistId: string, fillId: string, handedOut: boolean, reason: string): Promise<RxResult<{ patientId: string }>> {
  const db = getDb();
  const fill = await db.prescriptionFill.findUnique({ where: { id: fillId }, select: { prescription: { select: { patientId: true } } } });
  if (!fill) return { ok: false, error: "NOT_FOUND" };
  const { count } = await db.prescriptionFill.updateMany({
    where: { id: fillId, status: "to_dispense" },
    data: handedOut
      ? { status: "dispensed", handledAt: new Date(), handledById: pharmacistId }
      : { status: "not_dispensed", handledAt: new Date(), handledById: pharmacistId, pharmacyReason: reason },
  });
  if (count !== 1) return { ok: false, error: "NOT_WAITING" };
  const patientId = fill.prescription.patientId;
  await audit({ action: handedOut ? "rx.dispensed" : "rx.not_dispensed", actorId: pharmacistId, actorRole: "pharmacist", targetType: "patient", targetId: patientId, details: { fillId } });
  return { ok: true, patientId };
}
