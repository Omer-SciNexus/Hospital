"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CLINICAL_ROLES } from "@/config/access";
import { hasRole } from "@/config/roles";
import { alertSchema, allergySchema, closeSchema, confirmSchema, endAlertSchema, type AlertInput, type AllergyInput, type CloseInput, type ConfirmInput, type EndAlertInput } from "@/lib/allergies/rules";
import { getDb } from "../db";
import { myAccess } from "../family/family";
import { requireAnyRole, requireSession } from "../session";
import { addAlert, addAllergy, checkAllergies, closeAllergy, confirmAllergy, endAlert, reportAllergy, type AllergyError } from "./allergies";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const MESSAGES: Record<AllergyError, string> = {
  NOT_CLINICAL: "Only doctors and nurses can change allergies and alerts.",
  NO_ACCESS: "You no longer have access to this record.",
  NOT_FOUND: "We could not find this entry.",
  DUPLICATE: "This is already on the record.",
  NOT_WAITING: "Someone changed this a moment ago. Reload the page.",
};

const recordPath = (patientId: string) => `/dashboard/patients/${patientId}`;
const PATIENTS = "/dashboard/patients";
const MY_RECORD = "/dashboard/link-record";

async function requireClinician() {
  const { user } = await requireAnyRole(CLINICAL_ROLES, PATIENTS);
  return { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
}

function refreshRecord(patientId: string) {
  revalidatePath(recordPath(patientId));
  revalidatePath(PATIENTS);
}

/* ------------------------------------------------------------------ doctors and nurses */

export async function addAllergyToRecord(input: AllergyInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = allergySchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await addAllergy(viewer, parsed.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  refreshRecord(parsed.data.patientId);
  return { ok: true };
}

export async function confirmReportedAllergy(input: ConfirmInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await confirmAllergy(viewer, parsed.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  refreshRecord(result.patientId);
  return { ok: true };
}

/** Not adding a reported allergy, or removing one from the record. */
export async function closeAllergyEntry(input: CloseInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = closeSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await closeAllergy(viewer, parsed.data.allergyId, parsed.data.reason);
  if (!result.ok) return fail(MESSAGES[result.error]);
  refreshRecord(result.patientId);
  return { ok: true };
}

export async function markAllergiesChecked(patientId: string): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const id = z.uuid().safeParse(patientId);
  if (!id.success) return fail(MESSAGES.NOT_FOUND);
  const result = await checkAllergies(viewer, id.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  refreshRecord(id.data);
  return { ok: true };
}

export async function addRecordAlert(input: AlertInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = alertSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await addAlert(viewer, parsed.data);
  if (!result.ok) return fail(result.error === "DUPLICATE" ? "This alert is already on the record." : MESSAGES[result.error]);
  refreshRecord(parsed.data.patientId);
  return { ok: true };
}

export async function endRecordAlert(input: EndAlertInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = endAlertSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await endAlert(viewer, parsed.data.alertId, parsed.data.reason);
  if (!result.ok) return fail(MESSAGES[result.error]);
  refreshRecord(result.patientId);
  return { ok: true };
}

/* ------------------------------------------------------------------ patients and family members */

/** The patient reports an allergy; with `forAccess`, a family member who may act reports one for the person they care for. */
export async function reportMyAllergy(input: Omit<AllergyInput, "patientId">, forAccess?: string): Promise<{ ok: true } | Fail> {
  const { user } = await requireSession(MY_RECORD);
  const access = z.uuid().optional().safeParse(forAccess);
  if (!access.success) return fail(MESSAGES.NOT_FOUND);

  let by: Parameters<typeof reportAllergy>[0];
  if (access.data) {
    const held = await myAccess(user.id, access.data);
    if (!held || held.level !== "act") return fail("You can't do this for this person. Their family access may have ended, or you may only see their record.");
    by = { kind: "family", userId: user.id, patientId: held.patientId, accessId: held.id };
  } else {
    if (!hasRole(user.roles, "patient")) return fail(MESSAGES.NOT_FOUND);
    const record = await getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (!record) return fail("Link your hospital record first.");
    by = { kind: "patient", userId: user.id, patientId: record.id };
  }

  const parsed = allergySchema.safeParse({ ...input, patientId: by.patientId });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await reportAllergy(by, parsed.data);
  if (!result.ok) return fail(result.error === "DUPLICATE" ? "This allergy is already on the record." : MESSAGES[result.error]);
  revalidatePath(MY_RECORD);
  refreshRecord(by.patientId);
  if (by.accessId) revalidatePath(`/dashboard/family/${by.accessId}`);
  return { ok: true };
}
