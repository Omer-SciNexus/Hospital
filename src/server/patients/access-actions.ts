"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BREAK_GLASS_REASONS, CLINICAL_ROLES, clinicalRoleOf, REVIEW_OUTCOMES, type AccessBasis, type BreakGlassReason, type ReviewOutcome } from "@/config/access";
import { departmentsBySlug } from "@/config/departments";
import { audit } from "../audit";
import { requireAnyRole, requireRole, type SignedIn } from "../session";
import { breakTheGlass, endDepartmentCare, getPatientAccess, joinCareTeam, leaveCareTeam, reviewEmergencyAccess, startDepartmentCare, type Viewer } from "./access";
import { parseSearch, searchPatients, type SearchInput } from "./records";

type Fail = { ok: false; error: string };
type Done = { ok: true } | Fail;
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";
const patientId = z.uuid();

const PATIENTS = "/dashboard/patients";
const REVIEW = "/dashboard/access-review";

function viewerOf(user: SignedIn["user"]): Viewer {
  return { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
}

async function requireClinician(returnTo = PATIENTS) {
  const { user } = await requireAnyRole(CLINICAL_ROLES, returnTo);
  return viewerOf(user);
}

/* ------------------------------------------------------------------ doctors and nurses */

export interface ClinicalSearchRow {
  id: string;
  mrn: string;
  name: string;
  birthDate: string;
  access: AccessBasis | null;
}

/** Finds any patient by hospital number or family name + birth date. Shows who needs "break the glass". */
export async function findPatientsClinical(input: SearchInput): Promise<{ ok: true; rows: ClinicalSearchRow[] } | Fail> {
  const viewer = await requireClinician();
  const parsed = parseSearch(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const found = await searchPatients(parsed.data);
  const rows = await Promise.all(
    found.map(async (p) => ({
      id: p.id,
      mrn: p.mrn,
      name: `${p.givenName} ${p.familyName}`,
      birthDate: p.birthDate.toISOString().slice(0, 10),
      access: (await getPatientAccess(viewer, p.id))?.basis ?? null,
    })),
  );
  await audit({ action: "patient.search", actorId: viewer.id, actorRole: clinicalRoleOf(viewer.roles), details: { by: "mrn" in parsed.data ? "mrn" : "name", results: rows.length } });
  return { ok: true, rows };
}

const breakGlassInput = z.object({
  patientId,
  category: z.enum(Object.keys(BREAK_GLASS_REASONS) as [BreakGlassReason, ...BreakGlassReason[]], "Choose a reason"),
  reason: z.string().trim().min(10, "Please explain in a few words (at least 10 characters)").max(500, "Please keep it shorter"),
  understood: z.literal(true, "Please confirm that you understand this is checked"),
});

export async function openEmergencyAccess(input: z.input<typeof breakGlassInput>): Promise<Done> {
  const viewer = await requireClinician();
  const parsed = breakGlassInput.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await breakTheGlass(viewer, parsed.data.patientId, parsed.data.category, parsed.data.reason);
  if (!result.ok) return fail(result.error === "HAS_ACCESS" ? "You can already open this record." : "Record not found.");
  revalidatePath(`${PATIENTS}/${parsed.data.patientId}`);
  return { ok: true };
}

export async function joinMyCareTeam(id: string): Promise<Done> {
  const viewer = await requireClinician();
  const parsed = patientId.safeParse(id);
  if (!parsed.success) return fail("Record not found.");
  const result = await joinCareTeam(viewer, parsed.data);
  if (!result.ok) {
    return fail(
      result.error === "ALREADY"
        ? "You are already in the care team."
        : "You can join the care team only of patients your department is caring for. Emergency access is not enough.",
    );
  }
  revalidatePath(`${PATIENTS}/${parsed.data}`);
  return { ok: true };
}

export async function leaveMyCareTeam(id: string): Promise<Done> {
  const viewer = await requireClinician();
  const parsed = patientId.safeParse(id);
  if (!parsed.success) return fail("Record not found.");
  const result = await leaveCareTeam(viewer, parsed.data);
  if (!result.ok) return fail("You are not in the care team.");
  revalidatePath(`${PATIENTS}/${parsed.data}`);
  return { ok: true };
}

/* ------------------------------------------------------------------ reception */

const careInput = z.object({ patientId, department: z.string().refine((slug) => slug in departmentsBySlug, "Choose a department") });

export async function addDepartmentCare(input: z.input<typeof careInput>): Promise<Done> {
  const { user } = await requireRole("reception", "/dashboard/reception");
  const parsed = careInput.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await startDepartmentCare(parsed.data.patientId, parsed.data.department, user.id);
  if (!result.ok) return fail(result.error === "ALREADY" ? "This department is already caring for the patient." : "Record not found.");
  revalidatePath(`/dashboard/reception/${parsed.data.patientId}`);
  return { ok: true };
}

export async function finishDepartmentCare(input: { careId: string; patientId: string }): Promise<Done> {
  const { user } = await requireRole("reception", "/dashboard/reception");
  const ids = z.object({ careId: z.uuid(), patientId }).safeParse(input);
  if (!ids.success) return fail("Not found.");
  if (!(await endDepartmentCare(ids.data.careId, user.id))) return fail("This care has already ended.");
  revalidatePath(`/dashboard/reception/${ids.data.patientId}`);
  return { ok: true };
}

/* ------------------------------------------------------------------ admin review */

const reviewInput = z.object({
  id: z.uuid(),
  outcome: z.enum(Object.keys(REVIEW_OUTCOMES) as [ReviewOutcome, ...ReviewOutcome[]], "Choose an outcome"),
  note: z.string().trim().max(500, "Please keep the note shorter"),
});

export async function reviewAccess(input: z.input<typeof reviewInput>): Promise<Done> {
  const { user } = await requireRole("admin", REVIEW);
  const parsed = reviewInput.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (parsed.data.outcome === "not_justified" && parsed.data.note.length < 5) return fail("Please write what happens next (for example, who you told).");
  const result = await reviewEmergencyAccess(parsed.data.id, parsed.data.outcome, parsed.data.note, user.id);
  if (!result.ok) {
    return fail({ OWN: "You cannot review your own emergency access. Ask another admin.", DONE: "This was already reviewed.", NOT_FOUND: "Not found." }[result.error]);
  }
  revalidatePath(REVIEW);
  return { ok: true };
}
