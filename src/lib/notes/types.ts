/** A note as shown on screen. Times are ready-made text in hospital time. */
export interface ShownNote {
  id: string;
  signed: boolean;
  author: string;
  authorRole: string;
  department: string | null;
  /** When the visit was, if the note is about one. */
  visit: string | null;
  /** For a discharge letter: the ward and dates of the stay. */
  stay: string | null;
  /** "Signed …" for signed notes, "Last saved …" for drafts. */
  when: string;
  summary: string;
  diagnosis: string;
  treatment: string;
  nextSteps: string;
  corrections: { id: string; text: string; when: string; author: string }[];
}

/** What doctors and nurses see: also whether they wrote it, and what the edit form needs. */
export interface StaffNote extends ShownNote {
  isMine: boolean;
  appointmentId: string | null;
  stayId: string | null;
  departmentSlug: string | null;
}

export interface NoteVisitChoice {
  id: string;
  doctorId: string;
  label: string;
}
