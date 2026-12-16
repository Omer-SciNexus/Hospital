"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CLINICAL_ROLES } from "@/config/access";
import {
  addBedsSchema,
  admitSchema,
  bedStatusSchema,
  cancelStaySchema,
  dischargeSchema,
  giveHandoverSchema,
  handoverIdSchema,
  moveSchema,
  parseBedLabels,
  sbarSchema,
  wardSchema,
  type AdmitInput,
  type BedStatusInput,
  type CancelStayInput,
  type DischargeInput,
  type GiveHandoverInput,
  type MoveInput,
  type SbarInput,
  type WardInput,
} from "@/lib/stays/rules";
import { requireAnyRole, requireRole } from "../session";
import { acceptHandover, giveHandover, saveSbar, withdrawHandover, type HandoverError } from "./handover";
import { admitPatient, cancelStay, dischargeStay, moveStay, type StayError } from "./stays";
import { addBeds, createWard, setBedStatus, setWardClosed, type WardAdminError } from "./wards";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const DB_MESSAGES = {
  ALREADY_ADMITTED: "This patient is already in hospital. Move them instead.",
  BED_TAKEN: "Someone else just took this bed. Choose another one.",
  WARD_CLOSED: "This ward is closed.",
  BED_CLOSED: "This bed is closed. Choose another one.",
  WARD_IN_USE: "Patients are still in this ward. Move or discharge them first.",
  BED_IN_USE: "A patient is in this bed. Move them first.",
  HANDOVER_OPEN: "You already handed this ward over. Withdraw that handover first.",
  TAKEN: "This name is already used.",
} as const;

const STAY_MESSAGES: Record<StayError, string> = {
  ...DB_MESSAGES,
  NOT_CLINICAL: "Only doctors and nurses can do this.",
  NOT_DOCTOR: "Only a doctor can admit, discharge or cancel a stay.",
  NO_ACCESS: "You no longer have access to this record.",
  NOT_FOUND: "We could not find this stay.",
  NOT_OPEN: "This patient is no longer in hospital. Reload the page.",
  NO_WARD: "Choose a ward.",
  SAME_PLACE: "The patient is already there.",
  OTHER_DEPARTMENT: "Moving a patient to a ward of another department is a doctor's decision.",
  CHANGED: "Someone changed this a moment ago. Reload the page.",
};

const WARD_MESSAGES: Record<WardAdminError, string> = {
  ...DB_MESSAGES,
  TAKEN: "A ward or bed with this name already exists.",
  NOT_FOUND: "We could not find this ward or bed.",
  NO_CHANGE: "Nothing to change. Reload the page.",
};

const HANDOVER_MESSAGES: Record<HandoverError, string> = {
  ...DB_MESSAGES,
  NOT_NURSE: "Only nurses can do this.",
  NO_ACCESS: "You no longer have access to this record.",
  NOT_OPEN: "This patient is no longer in the ward, or the handover is gone. Reload the page.",
  NO_WARD: "Choose one of your wards.",
  BAD_NURSE: "Choose a nurse of this ward's department (not yourself).",
  CHANGED: "Someone changed this a moment ago. Reload the page.",
};

const PATIENTS = "/dashboard/patients";
const WARD = "/dashboard/ward";
const HANDOVER = "/dashboard/handover";
const WARDS = "/dashboard/wards";

async function requireClinician() {
  const { user } = await requireAnyRole(CLINICAL_ROLES, WARD);
  return { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
}

async function requireNurse() {
  const { user } = await requireRole("nurse", HANDOVER);
  return { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
}

async function requireAdmin() {
  const { user } = await requireRole("admin", WARDS);
  return user.id;
}

function refreshStay(patientId: string) {
  revalidatePath(`${PATIENTS}/${patientId}`);
  revalidatePath(WARD);
  revalidatePath(HANDOVER);
}

/* ------------------------------------------------------------------ stays */

export async function admitToWard(input: AdmitInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = admitSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await admitPatient(viewer, parsed.data);
  if (!result.ok) return fail(STAY_MESSAGES[result.error]);
  refreshStay(parsed.data.patientId);
  return { ok: true };
}

export async function moveToBed(input: MoveInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await moveStay(viewer, parsed.data);
  if (!result.ok) return fail(STAY_MESSAGES[result.error]);
  refreshStay(result.patientId);
  return { ok: true };
}

export async function dischargePatient(input: DischargeInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = dischargeSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await dischargeStay(viewer, parsed.data);
  if (!result.ok) return fail(STAY_MESSAGES[result.error]);
  refreshStay(result.patientId);
  revalidatePath(PATIENTS);
  return { ok: true };
}

export async function cancelAdmission(input: CancelStayInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = cancelStaySchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await cancelStay(viewer, parsed.data);
  if (!result.ok) return fail(STAY_MESSAGES[result.error]);
  refreshStay(result.patientId);
  return { ok: true };
}

/* ------------------------------------------------------------------ handover */

export async function saveSbarNote(input: SbarInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireNurse();
  const parsed = sbarSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await saveSbar(viewer, parsed.data);
  if (!result.ok) return fail(HANDOVER_MESSAGES[result.error]);
  revalidatePath(HANDOVER);
  return { ok: true };
}

export async function handOverWard(input: GiveHandoverInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireNurse();
  const parsed = giveHandoverSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await giveHandover(viewer, parsed.data);
  if (!result.ok) return fail(HANDOVER_MESSAGES[result.error]);
  revalidatePath(HANDOVER);
  return { ok: true };
}

export async function confirmHandover(handoverId: string): Promise<{ ok: true } | Fail> {
  const viewer = await requireNurse();
  const id = handoverIdSchema.safeParse(handoverId);
  if (!id.success) return fail(HANDOVER_MESSAGES.NOT_OPEN);
  const result = await acceptHandover(viewer, id.data);
  if (!result.ok) return fail(HANDOVER_MESSAGES[result.error]);
  revalidatePath(HANDOVER);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function takeBackHandover(handoverId: string): Promise<{ ok: true } | Fail> {
  const viewer = await requireNurse();
  const id = handoverIdSchema.safeParse(handoverId);
  if (!id.success) return fail(HANDOVER_MESSAGES.NOT_OPEN);
  const result = await withdrawHandover(viewer, id.data);
  if (!result.ok) return fail(HANDOVER_MESSAGES[result.error]);
  revalidatePath(HANDOVER);
  return { ok: true };
}

/* ------------------------------------------------------------------ wards and beds (admin) */

export async function addWard(input: WardInput): Promise<{ ok: true } | Fail> {
  const adminId = await requireAdmin();
  const parsed = wardSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await createWard(adminId, parsed.data);
  if (!result.ok) return fail(WARD_MESSAGES[result.error]);
  revalidatePath(WARDS);
  return { ok: true };
}

export async function closeWard(wardId: string, closed: boolean): Promise<{ ok: true } | Fail> {
  const adminId = await requireAdmin();
  const id = z.uuid().safeParse(wardId);
  if (!id.success) return fail(WARD_MESSAGES.NOT_FOUND);
  const result = await setWardClosed(adminId, id.data, closed === true);
  if (!result.ok) return fail(WARD_MESSAGES[result.error]);
  revalidatePath(WARDS);
  return { ok: true };
}

export async function addWardBeds(input: { wardId: string; labels: string }): Promise<{ ok: true; count: number } | Fail> {
  const adminId = await requireAdmin();
  const parsed = addBedsSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const labels = parseBedLabels(parsed.data.labels);
  if (!labels.ok) return fail(labels.error);
  const result = await addBeds(adminId, parsed.data.wardId, labels.labels);
  if (!result.ok) return fail(WARD_MESSAGES[result.error]);
  revalidatePath(WARDS);
  return { ok: true, count: result.count ?? labels.labels.length };
}

export async function changeBed(input: BedStatusInput): Promise<{ ok: true } | Fail> {
  const adminId = await requireAdmin();
  const parsed = bedStatusSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await setBedStatus(adminId, parsed.data);
  if (!result.ok) return fail(WARD_MESSAGES[result.error]);
  revalidatePath(WARDS);
  return { ok: true };
}
