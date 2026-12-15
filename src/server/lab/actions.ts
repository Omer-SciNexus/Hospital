"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { CLINICAL_ROLES } from "@/config/access";
import { cancelSchema, orderSchema, releaseSchema, valuesSchema, type CancelInput, type OrderInput, type ReleaseInput, type ValuesInput } from "@/lib/lab/rules";
import { labResultForReview, labResultReady } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { requireAnyRole, requireRole } from "../session";
import { cancelLabOrder, createLabOrder, releaseLabOrder, saveLabValues, type LabError } from "./lab";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const MESSAGES: Record<LabError, string> = {
  NOT_CLINICAL: "Only doctors and nurses can order lab tests.",
  NOT_DOCTOR: "Only doctors can release lab results.",
  NO_ACCESS: "You no longer have access to this record.",
  DEPARTMENT: "Choose one of your departments.",
  NOT_FOUND: "We could not find this lab order.",
  NOT_OPEN: "The lab already finished or cancelled this order. Reload the page.",
  NOT_RESULTED: "This result is already released, or the lab has not finished it yet. Reload the page.",
  MISSING: "Please enter every value first.",
  BAD_VALUE: "Please check the values.",
};

const LAB_QUEUE = "/dashboard/lab-queue";
const RESULTS = "/dashboard/results";
const recordPath = (patientId: string) => `/dashboard/patients/${patientId}`;
const site = () => serverEnv.NEXT_PUBLIC_SITE_URL;

async function requireClinician() {
  const { user } = await requireAnyRole(CLINICAL_ROLES, "/dashboard/patients");
  return { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
}

/** Emails after the response, so a slow mail server never keeps anyone waiting. */
function mailLater(to: { name: string; email: string } | null, email: (name: string) => { subject: string; text: string; html: string }) {
  if (to) after(() => sendEmail(to.email, email(to.name)).catch(() => {}));
}

/* ------------------------------------------------------------------ doctors and nurses */

export async function orderLabTests(input: OrderInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await createLabOrder(viewer, parsed.data);
  if (!result.ok) return fail(result.message ?? MESSAGES[result.error]);
  revalidatePath(recordPath(parsed.data.patientId));
  revalidatePath(LAB_QUEUE);
  return { ok: true };
}

export async function cancelLabTests(input: CancelInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await cancelLabOrder({ kind: "clinician", viewer }, parsed.data.orderId, parsed.data.reason);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(recordPath(result.patientId));
  revalidatePath(LAB_QUEUE);
  return { ok: true };
}

export async function releaseLabResult(input: ReleaseInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = releaseSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await releaseLabOrder(viewer, parsed.data.orderId, parsed.data.comment);
  if (!result.ok) return fail(MESSAGES[result.error]);
  mailLater(result.tell, (name) => labResultReady(name, `${site()}${RESULTS}`));
  revalidatePath(recordPath(result.patientId));
  revalidatePath(RESULTS);
  return { ok: true };
}

/* ------------------------------------------------------------------ lab */

/** Saves the typed values; with `finish` the order goes to the doctor and is locked. */
export async function saveLabResults(input: ValuesInput): Promise<{ ok: true; finished: boolean } | Fail> {
  const { user } = await requireRole("lab", LAB_QUEUE);
  const parsed = valuesSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await saveLabValues(user.id, parsed.data.orderId, parsed.data.values, parsed.data.finish);
  if (!result.ok) return fail(result.message ?? MESSAGES[result.error]);
  if (result.finished) {
    mailLater(result.tell, (name) => labResultForReview(name, `${site()}${RESULTS}`));
    revalidatePath(recordPath(result.patientId));
    revalidatePath(RESULTS);
  }
  revalidatePath(LAB_QUEUE);
  revalidatePath(`${LAB_QUEUE}/${parsed.data.orderId}`);
  return { ok: true, finished: result.finished };
}

/** The lab cannot do the test (for example the sample is unusable). */
export async function cancelLabTestsAtLab(input: CancelInput): Promise<{ ok: true } | Fail> {
  const { user } = await requireRole("lab", LAB_QUEUE);
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await cancelLabOrder({ kind: "lab", userId: user.id }, parsed.data.orderId, parsed.data.reason);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(recordPath(result.patientId));
  revalidatePath(LAB_QUEUE);
  return { ok: true };
}
