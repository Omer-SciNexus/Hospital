"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { CLINICAL_ROLES } from "@/config/access";
import { correctionSchema, noteSchema, type CorrectionInput, type NoteInput } from "@/lib/notes/schemas";
import { visitNoteCorrected, visitNoteReady, type Email } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { requireAnyRole } from "../session";
import { addCorrection, deleteDraft, saveNote, type NoteError } from "./notes";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const MESSAGES: Record<NoteError, string> = {
  NOT_CLINICAL: "Only doctors and nurses can write visit notes.",
  NO_ACCESS: "You no longer have access to this record.",
  BAD_VISIT: "Choose a checked-in visit of this patient, or no visit.",
  BAD_STAY: "Choose a hospital stay of this patient that is not cancelled.",
  NOT_DOCTOR: "Only a doctor can write a discharge letter.",
  LETTER_EXISTS: "This stay already has a discharge letter (perhaps another doctor's draft).",
  DEPARTMENT: "Choose the department this note is for.",
  NEED_SUMMARY: "Please write a summary before you sign.",
  NOT_DRAFT: "This note is signed or no longer exists. Reload the page.",
  NOT_FOUND: "Note not found.",
};

const recordPath = (patientId: string) => `/dashboard/patients/${patientId}`;
const notesUrl = () => `${serverEnv.NEXT_PUBLIC_SITE_URL}/dashboard/records`;

async function requireClinician() {
  const { user } = await requireAnyRole(CLINICAL_ROLES, "/dashboard/patients");
  return { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
}

/** Sends the email after the response, so a slow mail server never keeps anyone waiting. */
function mailLater(to: { email: string } | null, email: (name: string) => Email, name = "") {
  if (to) after(() => sendEmail(to.email, email(name)).catch(() => {}));
}

/** Saves the form as a draft (`sign` false) or signs it, which shares it with the patient. */
export async function saveVisitNote(input: NoteInput, sign: boolean): Promise<{ ok: true; id: string } | Fail> {
  const viewer = await requireClinician();
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await saveNote(viewer, parsed.data, sign === true);
  if (!result.ok) return fail(result.message ?? MESSAGES[result.error]);
  if (result.tell) mailLater(result.tell, (name) => visitNoteReady(name, notesUrl()), result.tell.name);
  revalidatePath(recordPath(parsed.data.patientId));
  return { ok: true, id: result.id };
}

export async function deleteVisitNoteDraft(noteId: string): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const id = z.uuid().safeParse(noteId);
  if (!id.success) return fail(MESSAGES.NOT_FOUND);
  const result = await deleteDraft(viewer, id.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(recordPath(result.patientId));
  return { ok: true };
}

export async function correctVisitNote(input: CorrectionInput): Promise<{ ok: true } | Fail> {
  const viewer = await requireClinician();
  const parsed = correctionSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await addCorrection(viewer, parsed.data.noteId, parsed.data.text);
  if (!result.ok) return fail(MESSAGES[result.error]);
  if (result.tell) mailLater(result.tell, (name) => visitNoteCorrected(name, notesUrl()), result.tell.name);
  revalidatePath(recordPath(result.patientId));
  return { ok: true };
}
