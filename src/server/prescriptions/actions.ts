"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { CLINICAL_ROLES } from "@/config/access";
import { hasRole } from "@/config/roles";
import { decideSchema, handOutSchema, prescribeSchema, stopSchema, type DecideInput, type HandOutInput, type PrescribeInput, type StopInput } from "@/lib/prescriptions/rules";
import { getDb } from "../db";
import { rxRepeatDecided, rxRepeatRequested, type Email } from "../emails";
import { serverEnv } from "../env";
import { myAccess } from "../family/family";
import { sendEmail } from "../mail";
import { requireAnyRole, requireRole, requireSession } from "../session";
import { decideRepeat, handOut, prescribe, requestRepeat, stopPrescription, type RxError } from "./prescriptions";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const MESSAGES: Record<RxError, string> = {
  NOT_DOCTOR: "Only doctors can prescribe and decide on repeats.",
  NO_ACCESS: "You no longer have access to this record.",
  DEPARTMENT: "Choose one of your departments.",
  NOT_FOUND: "We could not find this prescription.",
  NOT_ACTIVE: "This prescription was already stopped. Reload the page.",
  NO_REPEAT: "You cannot ask for a repeat right now.",
  NOT_WAITING: "Someone handled this a moment ago. Reload the page.",
  ALLERGY: "This medicine matches an allergy on the record. To go on, write why.",
};

const MEDICINES = "/dashboard/prescriptions";
const PHARMACY = "/dashboard/rx-queue";
const recordPath = (patientId: string) => `/dashboard/patients/${patientId}`;
const url = (path: string) => `${serverEnv.NEXT_PUBLIC_SITE_URL}${path}`;

async function requireClinician() {
  const { user } = await requireAnyRole(CLINICAL_ROLES, "/dashboard/patients");
  return { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
}

/** Emails after the response, so a slow mail server never keeps anyone waiting. */
function mailLater(to: { name: string; email: string } | null, email: (name: string) => Email) {
  if (to) after(() => sendEmail(to.email, email(to.name)).catch(() => {}));
}

/* ------------------------------------------------------------------ doctors */

export async function prescribeMedicine(input: PrescribeInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = prescribeSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await prescribe(viewer, parsed.data);
  if (!result.ok) return fail(result.message ?? MESSAGES[result.error]);
  revalidatePath(recordPath(parsed.data.patientId));
  revalidatePath(PHARMACY);
  return { ok: true };
}

export async function stopMedicine(input: StopInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = stopSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await stopPrescription(viewer, parsed.data.prescriptionId, parsed.data.reason);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(recordPath(result.patientId));
  revalidatePath(PHARMACY);
  return { ok: true };
}

export async function decideRepeatRequest(input: DecideInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = decideSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await decideRepeat(viewer, parsed.data.fillId, parsed.data.approve, parsed.data.reason, parsed.data.allergyOverride);
  if (!result.ok) return fail(result.message ?? MESSAGES[result.error]);
  for (const person of result.tell) mailLater(person, (name) => rxRepeatDecided(name, parsed.data.approve, url(MEDICINES)));
  revalidatePath(recordPath(result.patientId));
  revalidatePath(MEDICINES);
  revalidatePath(PHARMACY);
  return { ok: true };
}

/* ------------------------------------------------------------------ patients and family members */

/** The patient asks for a repeat; with `forAccess`, a family member who may act asks for the person they care for. */
export async function askForRepeat(prescriptionId: string, forAccess?: string): Promise<{ ok: true } | Fail> {
  const { user } = await requireSession(MEDICINES);
  const ids = z.object({ prescriptionId: z.uuid(), forAccess: z.uuid().optional() }).safeParse({ prescriptionId, forAccess });
  if (!ids.success) return fail(MESSAGES.NOT_FOUND);

  let by: Parameters<typeof requestRepeat>[0];
  if (ids.data.forAccess) {
    const access = await myAccess(user.id, ids.data.forAccess);
    if (!access || access.level !== "act") return fail("You can't ask for this person. Their family access may have ended, or you may only see their record.");
    by = { kind: "family", userId: user.id, patientId: access.patientId, accessId: access.id };
  } else {
    if (!hasRole(user.roles, "patient")) return fail(MESSAGES.NOT_FOUND);
    const record = await getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!record) return fail("Link your hospital record first.");
    by = { kind: "patient", userId: user.id, patientId: record.id };
  }

  const result = await requestRepeat(by, ids.data.prescriptionId);
  if (!result.ok) return fail(result.message ?? MESSAGES[result.error]);
  mailLater(result.tell, (name) => rxRepeatRequested(name, url(MEDICINES)));
  revalidatePath(MEDICINES);
  revalidatePath(recordPath(by.patientId));
  if (by.accessId) revalidatePath(`/dashboard/family/${by.accessId}`);
  return { ok: true };
}

/* ------------------------------------------------------------------ pharmacy */

export async function handOutMedicine(input: HandOutInput): Promise<{ ok: true } | Fail> {
  const { user } = await requireRole("pharmacist", PHARMACY);
  const parsed = handOutSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await handOut(user.id, parsed.data.fillId, parsed.data.handedOut, parsed.data.reason);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(PHARMACY);
  revalidatePath(`${PHARMACY}/${parsed.data.fillId}`);
  revalidatePath(recordPath(result.patientId));
  return { ok: true };
}
