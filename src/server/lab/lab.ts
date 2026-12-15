import "server-only";
import { clinicalRoleOf } from "@/config/access";
import { departmentsBySlug } from "@/config/departments";
import { LAB_AUTO_RELEASE_DAYS, LAB_STATUSES, labTestsByCode, type LabFlag, type LabStatus } from "@/config/lab";
import { roleLabels, type AccountRole } from "@/config/roles";
import { analytesFor, flagFor, parseOrderValues, rangeText, type OrderInput } from "@/lib/lab/rules";
import { audit } from "../audit";
import { getDb } from "../db";
import { hospitalTime } from "../hospital-time";
import { getPatientAccess, type Viewer } from "../patients/access";

const DAY_MS = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ shown to people */

export interface LabValueRow {
  code: string;
  name: string;
  value: string;
  unit: string;
  range: string;
  flag: LabFlag;
}

export interface ShownLabOrder {
  id: string;
  status: LabStatus;
  statusLabel: string;
  tests: string[];
  urgent: boolean;
  note: string;
  orderedBy: string;
  ordered: string;
  department: string | null;
  resulted: string | null;
  released: string | null;
  releasedBy: string | null;
  autoReleased: boolean;
  comment: string;
  cancelled: string | null;
  cancelReason: string;
  /** Values grouped by test. Empty when they may not be shown (yet). */
  results: { test: string; rows: LabValueRow[] }[];
}

const person = { select: { name: true, roles: true, doctorProfile: { select: { displayName: true } } } } as const;
type Person = { name: string; roles: string[]; doctorProfile: { displayName: string } | null } | null;
const nameOf = (p: Person) => (p ? (p.doctorProfile?.displayName ?? p.name) : "A former staff member");

const orderSelect = {
  id: true,
  patientId: true,
  tests: true,
  urgent: true,
  note: true,
  department: true,
  orderedRole: true,
  createdAt: true,
  status: true,
  resultedAt: true,
  releasedAt: true,
  autoReleased: true,
  releaseComment: true,
  cancelledAt: true,
  cancelReason: true,
  orderedById: true,
  orderedBy: person,
  releasedBy: person,
  results: { select: { testCode: true, analyteCode: true, value: true, unit: true, refLow: true, refHigh: true, flag: true } },
} as const;

type Decimalish = { toString(): string } | null;
type OrderRow = {
  id: string;
  tests: string[];
  urgent: boolean;
  note: string;
  department: string | null;
  orderedRole: string;
  createdAt: Date;
  status: string;
  resultedAt: Date | null;
  releasedAt: Date | null;
  autoReleased: boolean;
  releaseComment: string;
  cancelledAt: Date | null;
  cancelReason: string;
  orderedBy: Person;
  releasedBy: Person;
  results: { testCode: string; analyteCode: string; value: Decimalish; unit: string; refLow: Decimalish; refHigh: Decimalish; flag: string }[];
};

const num = (d: Decimalish) => (d === null ? null : Number(d.toString()));
const testName = (code: string) => labTestsByCode[code]?.name ?? code;

/** Values in the order of the test list; values the catalogue no longer knows come last. */
function groupResults(order: OrderRow): ShownLabOrder["results"] {
  const byCode = new Map(order.results.map((r) => [r.analyteCode, r]));
  return order.tests
    .map((code) => {
      const rows = analytesFor([code])
        .map((a) => byCode.get(a.code) && { a, r: byCode.get(a.code)! })
        .filter((x): x is NonNullable<typeof x> => !!x)
        .map(({ a, r }) => ({
          code: a.code,
          name: a.name,
          value: String(num(r.value)),
          unit: r.unit,
          range: rangeText(num(r.refLow), num(r.refHigh)),
          flag: r.flag as LabFlag,
        }));
      return { test: testName(code), rows };
    })
    .filter((g) => g.rows.length > 0);
}

function shown(order: OrderRow, showValues: boolean): ShownLabOrder {
  const status = order.status as LabStatus;
  const role = roleLabels[order.orderedRole as AccountRole] ?? order.orderedRole;
  return {
    id: order.id,
    status,
    statusLabel: LAB_STATUSES[status] ?? order.status,
    tests: order.tests.map(testName),
    urgent: order.urgent,
    note: order.note,
    orderedBy: `${nameOf(order.orderedBy)} (${role})`,
    ordered: hospitalTime(order.createdAt),
    department: order.department ? (departmentsBySlug[order.department]?.name ?? order.department) : null,
    resulted: order.resultedAt ? hospitalTime(order.resultedAt) : null,
    released: order.releasedAt ? hospitalTime(order.releasedAt) : null,
    releasedBy: order.autoReleased ? null : order.releasedAt ? nameOf(order.releasedBy) : null,
    autoReleased: order.autoReleased,
    comment: order.releaseComment,
    cancelled: order.cancelledAt ? hospitalTime(order.cancelledAt) : null,
    cancelReason: order.cancelReason,
    results: showValues ? groupResults(order) : [],
  };
}

/* ------------------------------------------------------------------ reading */

/** Doctors and nurses with access to the record: every order, with values once the lab finished. The caller checks access. */
export async function listLabOrdersForStaff(patientId: string): Promise<ShownLabOrder[]> {
  const rows = await getDb().labOrder.findMany({ where: { patientId }, select: orderSelect, orderBy: { createdAt: "desc" }, take: 200 });
  return rows.map((o) => shown(o, o.status === "resulted" || o.status === "released"));
}

/** The patient (and family members): values only after release; open orders without values. */
export async function listLabOrdersForPatient(patientId: string): Promise<ShownLabOrder[]> {
  const rows = await getDb().labOrder.findMany({ where: { patientId }, select: orderSelect, orderBy: { createdAt: "desc" }, take: 500 });
  return rows.map((o) => shown(o, o.status === "released"));
}

/** For the doctor's and nurse's "Lab results" page: results waiting for release on records they can open, and their own open orders. */
export async function labWorkFor(viewer: Viewer) {
  const db = getDb();
  const open = { endedAt: null } as const;
  const mine = {
    OR: [
      { orderedById: viewer.id },
      { patient: { careTeam: { some: { userId: viewer.id, ...open } } } },
      ...(viewer.departments.length ? [{ patient: { departmentCare: { some: { department: { in: viewer.departments }, ...open } } } }] : []),
    ],
  };
  const select = { ...orderSelect, patient: { select: { id: true, givenName: true, familyName: true, mrn: true } } } as const;
  const [toRelease, waiting] = await Promise.all([
    db.labOrder.findMany({ where: { status: "resulted", ...mine }, select, orderBy: { resultedAt: "asc" }, take: 200 }),
    db.labOrder.findMany({ where: { status: "ordered", orderedById: viewer.id }, select, orderBy: { createdAt: "asc" }, take: 200 }),
  ]);
  const withPatient = (o: (typeof toRelease)[number], values: boolean) => ({
    ...shown(o, values),
    patient: { id: o.patient.id, name: `${o.patient.givenName} ${o.patient.familyName}`, mrn: o.patient.mrn },
    abnormal: o.results.filter((r) => r.flag !== "normal").length,
  });
  return { toRelease: toRelease.map((o) => withPatient(o, true)), waiting: waiting.map((o) => withPatient(o, false)) };
}

export type LabQueueRow = {
  id: string;
  patient: { name: string; birthDate: string; mrn: string };
  tests: string[];
  urgent: boolean;
  note: string;
  ordered: string;
  department: string | null;
  status: LabStatus;
  resulted: string | null;
  entered: number;
  needed: number;
};

/** The lab's list: orders waiting (urgent first, then oldest), and what this person finished in the last week. */
export async function labQueue(labUserId: string): Promise<{ open: LabQueueRow[]; done: LabQueueRow[] }> {
  const db = getDb();
  const select = {
    id: true,
    tests: true,
    urgent: true,
    note: true,
    createdAt: true,
    department: true,
    status: true,
    resultedAt: true,
    patient: { select: { givenName: true, familyName: true, birthDate: true, mrn: true } },
    _count: { select: { results: true } },
  } as const;
  const [open, done] = await Promise.all([
    db.labOrder.findMany({ where: { status: "ordered" }, select, orderBy: [{ urgent: "desc" }, { createdAt: "asc" }], take: 300 }),
    db.labOrder.findMany({
      where: { resultedById: labUserId, resultedAt: { gte: new Date(Date.now() - 7 * DAY_MS) } },
      select,
      orderBy: { resultedAt: "desc" },
      take: 100,
    }),
  ]);
  const row = (o: (typeof open)[number]): LabQueueRow => ({
    id: o.id,
    patient: { name: `${o.patient.givenName} ${o.patient.familyName}`, birthDate: o.patient.birthDate.toISOString().slice(0, 10), mrn: o.patient.mrn },
    tests: o.tests.map(testName),
    urgent: o.urgent,
    note: o.note,
    ordered: hospitalTime(o.createdAt),
    department: o.department ? (departmentsBySlug[o.department]?.name ?? o.department) : null,
    status: o.status as LabStatus,
    resulted: o.resultedAt ? hospitalTime(o.resultedAt) : null,
    entered: o._count.results,
    needed: analytesFor(o.tests).length,
  });
  return { open: open.map(row), done: done.map(row) };
}

/** One order for the lab's entry form. Opening it is logged as a look at the patient's record. */
export async function labOrderForEntry(labUserId: string, orderId: string) {
  const db = getDb();
  const order = await db.labOrder.findUnique({
    where: { id: orderId },
    select: { ...orderSelect, patient: { select: { id: true, givenName: true, familyName: true, birthDate: true, mrn: true } } },
  });
  if (!order) return null;
  await audit({
    action: "patient.record_viewed",
    actorId: labUserId,
    actorRole: "lab",
    targetType: "patient",
    targetId: order.patientId,
    details: { basis: "lab_order", orderId: order.id },
  });
  const typed = Object.fromEntries(order.results.map((r) => [r.analyteCode, String(num(r.value))]));
  return {
    order: shown(order, true),
    patient: {
      name: `${order.patient.givenName} ${order.patient.familyName}`,
      birthDate: order.patient.birthDate.toISOString().slice(0, 10),
      mrn: order.patient.mrn,
    },
    fields: analytesFor(order.tests).map((a) => ({
      code: a.code,
      name: a.name,
      test: a.testName,
      unit: a.unit,
      range: rangeText(a.low, a.high),
      value: typed[a.code] ?? "",
    })),
  };
}

/* ------------------------------------------------------------------ writing */

export type LabError = "NOT_CLINICAL" | "NOT_DOCTOR" | "NO_ACCESS" | "DEPARTMENT" | "NOT_FOUND" | "NOT_OPEN" | "NOT_RESULTED" | "MISSING" | "BAD_VALUE";
type Tell = { name: string; email: string } | null;
export type LabResult<T = object> = ({ ok: true } & T) | { ok: false; error: LabError; message?: string };

/** The account linked to the record, if it can get email. */
async function patientToTell(patientId: string): Promise<Tell> {
  const record = await getDb().patient.findUnique({
    where: { id: patientId },
    select: { user: { select: { name: true, email: true, emailVerified: true, deletionRequestedAt: true } } },
  });
  const user = record?.user;
  return user && user.emailVerified && !user.deletionRequestedAt ? { name: user.name, email: user.email } : null;
}

/** A doctor or nurse with access to the record orders tests. */
export async function createLabOrder(viewer: Viewer, input: OrderInput & { tests: string[]; urgent: boolean; note: string }): Promise<LabResult<{ id: string }>> {
  const role = clinicalRoleOf(viewer.roles);
  if (!role) return { ok: false, error: "NOT_CLINICAL" };
  const access = await getPatientAccess(viewer, input.patientId);
  if (!access) return { ok: false, error: "NO_ACCESS" };
  if (input.department && !viewer.departments.includes(input.department)) return { ok: false, error: "DEPARTMENT" };
  const department = input.department || viewer.departments[0] || null;

  const order = await getDb().labOrder.create({
    data: { patientId: input.patientId, tests: input.tests, urgent: input.urgent, note: input.note, department, orderedById: viewer.id, orderedRole: role },
    select: { id: true },
  });
  await audit({
    action: "lab.ordered",
    actorId: viewer.id,
    actorRole: role,
    targetType: "patient",
    targetId: input.patientId,
    details: { orderId: order.id, tests: input.tests.join(","), urgent: input.urgent, basis: access.basis },
  });
  return { ok: true, id: order.id };
}

/** Cancels an order the lab has not finished: a doctor or nurse with access to the record, or the lab. */
export async function cancelLabOrder(
  by: { kind: "clinician"; viewer: Viewer } | { kind: "lab"; userId: string },
  orderId: string,
  reason: string,
): Promise<LabResult<{ patientId: string }>> {
  const db = getDb();
  const order = await db.labOrder.findUnique({ where: { id: orderId }, select: { patientId: true, status: true } });
  if (!order) return { ok: false, error: "NOT_FOUND" };
  let role: string = "lab";
  const userId = by.kind === "lab" ? by.userId : by.viewer.id;
  if (by.kind === "clinician") {
    role = clinicalRoleOf(by.viewer.roles) ?? "";
    if (!role) return { ok: false, error: "NOT_CLINICAL" };
    if (!(await getPatientAccess(by.viewer, order.patientId))) return { ok: false, error: "NO_ACCESS" };
  }
  const { count } = await db.labOrder.updateMany({
    where: { id: orderId, status: "ordered" },
    data: { status: "cancelled", cancelledAt: new Date(), cancelledById: userId, cancelReason: reason },
  });
  if (count !== 1) return { ok: false, error: "NOT_OPEN" };
  // The reason is free text: the audit row keeps only who, when and which order.
  await audit({ action: "lab.cancelled", actorId: userId, actorRole: role, targetType: "patient", targetId: order.patientId, details: { orderId } });
  return { ok: true, patientId: order.patientId };
}

/**
 * The lab saves the typed values. With `finish`, every value must be there; the order then
 * goes to the doctor and can no longer change. Returns whom to tell (the person who ordered).
 */
export async function saveLabValues(
  labUserId: string,
  orderId: string,
  typed: Record<string, string>,
  finish: boolean,
): Promise<LabResult<{ patientId: string; finished: boolean; tell: Tell }>> {
  const db = getDb();
  const order = await db.labOrder.findUnique({
    where: { id: orderId },
    select: { patientId: true, status: true, tests: true, orderedBy: { select: { name: true, email: true, disabledAt: true, roles: true } } },
  });
  if (!order) return { ok: false, error: "NOT_FOUND" };
  if (order.status !== "ordered") return { ok: false, error: "NOT_OPEN" };
  const parsed = parseOrderValues(order.tests, typed);
  if (!parsed.ok) return { ok: false, error: "BAD_VALUE", message: parsed.error };
  if (finish && parsed.missing.length) return { ok: false, error: "MISSING", message: `Please enter every value first. Missing: ${parsed.missing.join(", ")}.` };

  const keep = parsed.values.map((v) => v.analyte.code);
  try {
    await db.$transaction(async (tx) => {
      // A box the lab emptied again removes that value.
      await tx.labResult.deleteMany({ where: { orderId, analyteCode: { notIn: keep } } });
      for (const { analyte, value } of parsed.values) {
        const data = {
          testCode: analyte.testCode,
          value,
          unit: analyte.unit,
          refLow: analyte.low ?? null,
          refHigh: analyte.high ?? null,
          flag: flagFor(value, analyte.low, analyte.high),
        };
        await tx.labResult.upsert({ where: { orderId_analyteCode: { orderId, analyteCode: analyte.code } }, create: { orderId, analyteCode: analyte.code, ...data }, update: data });
      }
      if (finish) {
        const done = await tx.labOrder.updateMany({ where: { id: orderId, status: "ordered" }, data: { status: "resulted", resultedAt: new Date(), resultedById: labUserId } });
        if (done.count !== 1) throw new Error("LAB_NOT_OPEN");
      }
    });
  } catch (error) {
    // The order was finished or cancelled a moment ago (the database refuses changes then).
    if (error instanceof Error && (error.message === "LAB_NOT_OPEN" || error.message.includes("cannot change"))) return { ok: false, error: "NOT_OPEN" };
    throw error;
  }

  await audit({
    action: finish ? "lab.resulted" : "lab.values_saved",
    actorId: labUserId,
    actorRole: "lab",
    targetType: "patient",
    targetId: order.patientId,
    details: { orderId, values: parsed.values.length },
  });
  const orderer = order.orderedBy;
  const tell = finish && orderer && !orderer.disabledAt && clinicalRoleOf(orderer.roles) ? { name: orderer.name, email: orderer.email } : null;
  return { ok: true, patientId: order.patientId, finished: finish, tell };
}

/** A doctor with access to the record releases the result to the patient, with an optional comment. */
export async function releaseLabOrder(viewer: Viewer, orderId: string, comment: string): Promise<LabResult<{ patientId: string; tell: Tell }>> {
  if (clinicalRoleOf(viewer.roles) !== "doctor") return { ok: false, error: "NOT_DOCTOR" };
  const db = getDb();
  const order = await db.labOrder.findUnique({ where: { id: orderId }, select: { patientId: true } });
  if (!order) return { ok: false, error: "NOT_FOUND" };
  const access = await getPatientAccess(viewer, order.patientId);
  if (!access) return { ok: false, error: "NO_ACCESS" };
  const { count } = await db.labOrder.updateMany({
    where: { id: orderId, status: "resulted" },
    data: { status: "released", releasedAt: new Date(), releasedById: viewer.id, releaseComment: comment },
  });
  if (count !== 1) return { ok: false, error: "NOT_RESULTED" };
  await audit({
    action: "lab.released",
    actorId: viewer.id,
    actorRole: "doctor",
    targetType: "patient",
    targetId: order.patientId,
    details: { orderId, comment: comment.length > 0, basis: access.basis },
  });
  return { ok: true, patientId: order.patientId, tell: await patientToTell(order.patientId) };
}

/**
 * Housekeeping: results nobody released within LAB_AUTO_RELEASE_DAYS are shown to the patient,
 * who has a right to their data. Returns whom to tell.
 */
export async function autoReleaseDue(now = new Date()): Promise<{ count: number; tell: NonNullable<Tell>[] }> {
  const db = getDb();
  const due = await db.labOrder.findMany({
    where: { status: "resulted", resultedAt: { lte: new Date(now.getTime() - LAB_AUTO_RELEASE_DAYS * DAY_MS) } },
    select: { id: true, patientId: true },
    take: 500,
  });
  const tell: NonNullable<Tell>[] = [];
  let count = 0;
  for (const order of due) {
    const done = await db.labOrder.updateMany({ where: { id: order.id, status: "resulted" }, data: { status: "released", releasedAt: now, autoReleased: true } });
    if (done.count !== 1) continue;
    count++;
    await audit({ action: "lab.released", actorRole: "system", targetType: "patient", targetId: order.patientId, details: { orderId: order.id, auto: true } });
    const person = await patientToTell(order.patientId);
    if (person && !tell.some((t) => t.email === person.email)) tell.push(person);
  }
  return { count, tell };
}
