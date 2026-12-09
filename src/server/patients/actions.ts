"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { LINK_ACCOUNT_MAX_FAILS_PER_DAY } from "@/config/patients";
import { hasRole } from "@/config/roles";
import { audit } from "../audit";
import { serverEnv } from "../env";
import { requireRole, requireSession } from "../session";
import {
  birthDateField,
  createLinkCode,
  idDocumentField,
  redeemLinkCode,
  registerInputSchema,
  registerPatient,
  revokeLinkCodes,
  parseSearch,
  searchPatients,
  unlinkAccount,
  type RedeemError,
  type SearchInput,
} from "./records";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const RECEPTION = "/dashboard/reception";
const patientId = z.uuid();

async function requireReception() {
  const { user } = await requireRole("reception", RECEPTION);
  return user;
}

export interface PatientRow {
  id: string;
  mrn: string;
  name: string;
  birthDate: string;
  linked: boolean;
}

export async function findPatients(input: SearchInput): Promise<{ ok: true; rows: PatientRow[] } | Fail> {
  const staff = await requireReception();
  const parsed = parseSearch(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const rows = await searchPatients(parsed.data);
  // What was searched for is personal data, so only the kind of search and the count are kept.
  await audit({ action: "patient.search", actorId: staff.id, actorRole: "reception", details: { by: "mrn" in parsed.data ? "mrn" : "name", results: rows.length } });
  return {
    ok: true,
    rows: rows.map((p) => ({ id: p.id, mrn: p.mrn, name: `${p.givenName} ${p.familyName}`, birthDate: p.birthDate.toISOString().slice(0, 10), linked: !!p.userId })),
  };
}

/**
 * Registers a record and opens it. The redirect comes with the action's answer: moving on in
 * the browser after the action (router.push) sometimes never finished on slow machines.
 */
export async function addPatient(input: z.input<typeof registerInputSchema>): Promise<Fail & { existingId?: string }> {
  const staff = await requireReception();
  const parsed = registerInputSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await registerPatient(parsed.data, staff.id);
  if (result.ok) redirect(`${RECEPTION}/${result.id}`);
  if (result.error === "DUPLICATE") return { ok: false, error: "A record with this name and birth date already exists.", existingId: result.existingId };
  return fail("The record could not be saved. Please try again.");
}

const codeInput = z.object({
  patientId,
  idDocument: idDocumentField,
  idChecked: z.literal(true, "Please confirm that you checked the ID"),
});

export async function makeLinkCode(input: z.input<typeof codeInput>): Promise<{ ok: true; code: string; expiresAt: string; url: string } | Fail> {
  const staff = await requireReception();
  const parsed = codeInput.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await createLinkCode(parsed.data.patientId, parsed.data.idDocument, staff.id);
  if (!result.ok) return fail(result.error === "ALREADY_LINKED" ? "This record is already linked to an online account." : "Record not found.");
  revalidatePath(`${RECEPTION}/${parsed.data.patientId}`);
  return {
    ok: true,
    code: result.code,
    expiresAt: result.expiresAt.toISOString(),
    url: `${serverEnv.NEXT_PUBLIC_SITE_URL}/dashboard/link-record?code=${result.code}`,
  };
}

export async function cancelLinkCodes(id: string): Promise<{ ok: true } | Fail> {
  const staff = await requireReception();
  const parsed = patientId.safeParse(id);
  if (!parsed.success) return fail("Record not found.");
  if ((await revokeLinkCodes(parsed.data, staff.id)) === 0) return fail("There is no open code for this record.");
  revalidatePath(`${RECEPTION}/${parsed.data}`);
  return { ok: true };
}

const unlinkInput = z.object({ patientId, reason: z.string().trim().min(5, "Please write a short reason").max(300, "Please keep the reason short") });

export async function removeAccountLink(input: z.input<typeof unlinkInput>): Promise<{ ok: true } | Fail> {
  const staff = await requireReception();
  const parsed = unlinkInput.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  if (!(await unlinkAccount(parsed.data.patientId, parsed.data.reason, staff.id))) return fail("This record is not linked to an online account.");
  revalidatePath(`${RECEPTION}/${parsed.data.patientId}`);
  return { ok: true };
}

/* ------------------------------------------------------------------ patient side */

const redeemMessages: Record<RedeemError, string> = {
  BAD_CODE: "The code or the birth date is not right, or the code has expired. Please check both and try again.",
  BLOCKED: `Too many wrong tries (${LINK_ACCOUNT_MAX_FAILS_PER_DAY} in a day). Please try again tomorrow, or ask reception for help.`,
  ALREADY_LINKED: "Your account is already linked to a hospital record.",
  RECORD_TAKEN: "This record is already linked to another online account. Please ask reception for help.",
  OWN_CODE: "You made this code yourself. Please ask a colleague at reception to make your code.",
};

const redeemInput = z.object({ code: z.string().trim().min(1, "Please enter the code from reception").max(40), birthDate: birthDateField });

/** Links the record, then shows the "linked" page (redirect in the answer, as in addPatient). */
export async function linkMyRecord(input: z.input<typeof redeemInput>): Promise<Fail> {
  const { user } = await requireSession("/dashboard/link-record");
  if (!hasRole(user.roles, "patient")) return fail("Only patient accounts can be linked to a hospital record.");
  const parsed = redeemInput.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await redeemLinkCode({ code: parsed.data.code, birthDate: parsed.data.birthDate, user });
  if (!result.ok) return fail(redeemMessages[result.error]);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/link-record?linked=1");
}
