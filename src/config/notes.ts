/**
 * Visit notes: what a doctor or nurse writes about a patient, usually after a visit.
 * A draft is seen only by its author. Signing shares it with the patient at once,
 * and a signed note never changes: mistakes get a dated correction below it.
 */

/** The four parts of a note, in the order they are shown. */
export const NOTE_FIELDS = [
  { key: "summary", label: "Summary", hint: "What the visit was about and what you found." },
  { key: "diagnosis", label: "Diagnosis", hint: "Leave empty if there is none yet." },
  { key: "treatment", label: "Treatment and advice", hint: "Medicines, procedures, advice given." },
  { key: "nextSteps", label: "Next steps", hint: "Follow-up visits, tests, when to come back." },
] as const;

export type NoteFieldKey = (typeof NOTE_FIELDS)[number]["key"];

/** Characters per part. Long enough for a full note, short enough to stop pasted documents. */
export const NOTE_FIELD_MAX = 4000;
export const CORRECTION_MIN = 10;
export const CORRECTION_MAX = 2000;

/** Checked-in visits this many days back can be chosen as the visit a note is about. */
export const NOTE_VISIT_DAYS = 60;
