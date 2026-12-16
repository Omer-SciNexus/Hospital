import { z } from "zod";
import { CORRECTION_MAX, CORRECTION_MIN, NOTE_FIELD_MAX } from "@/config/notes";

const part = (label: string) => z.string().trim().max(NOTE_FIELD_MAX, `${label} is too long (at most ${NOTE_FIELD_MAX} characters)`);
const optionalId = z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || undefined);

/** A note as typed in the form. Saving a draft needs nothing filled in; signing needs a summary. */
export const noteSchema = z.object({
  patientId: z.uuid(),
  /** Set when an existing draft is saved again. */
  noteId: optionalId,
  appointmentId: optionalId,
  /** Set for a discharge letter: the hospital stay it is about (doctors only, never with a visit). */
  stayId: optionalId,
  department: z.string().trim().max(64).optional().transform((v) => v || undefined),
  summary: part("Summary"),
  diagnosis: part("Diagnosis"),
  treatment: part("Treatment and advice"),
  nextSteps: part("Next steps"),
});

export type NoteInput = z.input<typeof noteSchema>;
export type NoteValues = z.output<typeof noteSchema>;

/** Why a note cannot be signed yet, or null when it can. */
export function signProblem(note: Pick<NoteValues, "summary">): string | null {
  return note.summary ? null : "Please write a summary before you sign.";
}

export const correctionSchema = z.object({
  noteId: z.uuid(),
  text: z
    .string()
    .trim()
    .min(CORRECTION_MIN, `Please explain the correction (at least ${CORRECTION_MIN} characters)`)
    .max(CORRECTION_MAX, `Please keep it shorter (at most ${CORRECTION_MAX} characters)`),
});

export type CorrectionInput = z.input<typeof correctionSchema>;

/**
 * Which department a note belongs to. A note about a visit takes the visit's department.
 * Otherwise it is one of the author's departments: the one they chose, or their only one.
 */
export function noteDepartment(input: { visitDepartment?: string; chosen?: string; authorDepartments: readonly string[] }):
  | { ok: true; department: string | null }
  | { ok: false; error: string } {
  if (input.visitDepartment) return { ok: true, department: input.visitDepartment };
  const mine = input.authorDepartments;
  if (input.chosen) return mine.includes(input.chosen) ? { ok: true, department: input.chosen } : { ok: false, error: "Choose one of your departments." };
  if (mine.length === 0) return { ok: true, department: null };
  if (mine.length === 1) return { ok: true, department: mine[0] };
  return { ok: false, error: "Choose the department this note is for." };
}
