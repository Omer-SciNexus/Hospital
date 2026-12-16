"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CLINICAL_ROLES } from "@/config/access";
import { NEWS_BANDS, type NewsBand } from "@/config/vitals";
import { errorSchema, reviewSchema, vitalsSchema, type ErrorInput, type ReviewInput, type VitalsInput } from "@/lib/vitals/rules";
import { requireAnyRole } from "../session";
import { markVitalsInError, recordVitals, reviewVitals, type VitalsError } from "./vitals";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const MESSAGES: Record<VitalsError, string> = {
  NOT_CLINICAL: "Only doctors and nurses can record vital signs.",
  NOT_DOCTOR: "Only a doctor can mark a warning score as seen.",
  NO_ACCESS: "You no longer have access to this record.",
  NOT_FOUND: "We could not find this set of vital signs.",
  NOT_WAITING: "Someone changed this a moment ago. Reload the page.",
  NOTHING_TO_REVIEW: "Nothing is waiting for review on this record any more.",
  BAD_TIME: "Please check the time.",
};

const PATIENTS = "/dashboard/patients";
const VITALS = "/dashboard/vitals";

async function requireClinician() {
  const { user } = await requireAnyRole(CLINICAL_ROLES, PATIENTS);
  return { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
}

function refresh(patientId: string) {
  revalidatePath(`${PATIENTS}/${patientId}`);
  revalidatePath(VITALS);
}

/** Saves a set. When the score needs a doctor, `warning` says so (the form shows it as a toast). */
export async function addVitalSigns(input: VitalsInput): Promise<{ ok: true; warning?: string; score: number | null; band: NewsBand | null } | Fail> {
  const viewer = await requireClinician();
  const parsed = vitalsSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await recordVitals(viewer, parsed.data);
  if (!result.ok) return fail(result.message ?? MESSAGES[result.error]);
  refresh(parsed.data.patientId);
  const band = result.band;
  const warning = band && band !== "low" ? `NEWS2 ${result.score}: ${NEWS_BANDS[band].action} The list does not replace a call.` : undefined;
  return { ok: true, score: result.score, band, ...(warning ? { warning } : {}) };
}

export async function markVitalSignsInError(input: ErrorInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = errorSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await markVitalsInError(viewer, parsed.data.vitalsId, parsed.data.reason);
  if (!result.ok) return fail(MESSAGES[result.error]);
  refresh(result.patientId);
  return { ok: true };
}

export async function markScoreSeen(input: ReviewInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await reviewVitals(viewer, parsed.data.patientId, parsed.data.note);
  if (!result.ok) return fail(MESSAGES[result.error]);
  refresh(parsed.data.patientId);
  revalidatePath(PATIENTS);
  return { ok: true };
}
