import "server-only";
import { clinicalRoleOf } from "@/config/access";
import { departmentsBySlug } from "@/config/departments";
import { NOTE_VISIT_DAYS } from "@/config/notes";
import { roleLabels, type AccountRole } from "@/config/roles";
import { noteDepartment, signProblem, type NoteValues } from "@/lib/notes/schemas";
import type { NoteVisitChoice, ShownNote, StaffNote } from "@/lib/notes/types";
import { audit } from "../audit";
import { getDb } from "../db";
import { hospitalTime } from "../hospital-time";
import { getPatientAccess, type Viewer } from "../patients/access";
import { dbRefusal } from "../stays/shared";
import { stayLabel } from "../stays/stays";

const DAY_MS = 24 * 60 * 60 * 1000;

const departmentName = (slug: string | null) => (slug ? (departmentsBySlug[slug]?.name ?? slug) : null);
const personName = (u: { name: string; doctorProfile: { displayName: string } | null }) => u.doctorProfile?.displayName ?? u.name;
const author = { select: { name: true, doctorProfile: { select: { displayName: true } } } } as const;

const noteSelect = {
  id: true,
  authorId: true,
  authorRole: true,
  department: true,
  appointmentId: true,
  stayId: true,
  summary: true,
  diagnosis: true,
  treatment: true,
  nextSteps: true,
  updatedAt: true,
  signedAt: true,
  author,
  appointment: { select: { startsAt: true, department: true } },
  stay: { select: { admittedAt: true, dischargedAt: true, ward: { select: { name: true } } } },
  corrections: { select: { id: true, text: true, createdAt: true, author }, orderBy: { createdAt: "asc" } },
} as const;

type NoteRow = {
  id: string;
  authorId: string;
  authorRole: string;
  department: string | null;
  appointmentId: string | null;
  stayId: string | null;
  summary: string;
  diagnosis: string;
  treatment: string;
  nextSteps: string;
  updatedAt: Date;
  signedAt: Date | null;
  author: { name: string; doctorProfile: { displayName: string } | null };
  appointment: { startsAt: Date; department: string } | null;
  stay: { admittedAt: Date; dischargedAt: Date | null; ward: { name: string } } | null;
  corrections: { id: string; text: string; createdAt: Date; author: { name: string; doctorProfile: { displayName: string } | null } }[];
};

function shown(n: NoteRow): ShownNote {
  return {
    id: n.id,
    signed: !!n.signedAt,
    author: personName(n.author),
    authorRole: roleLabels[n.authorRole as AccountRole] ?? n.authorRole,
    department: departmentName(n.department),
    visit: n.appointment ? hospitalTime(n.appointment.startsAt) : null,
    stay: n.stay ? stayLabel(n.stay.ward.name, n.stay.admittedAt, n.stay.dischargedAt) : null,
    when: n.signedAt ? `Signed ${hospitalTime(n.signedAt)}` : `Last saved ${hospitalTime(n.updatedAt)}`,
    summary: n.summary,
    diagnosis: n.diagnosis,
    treatment: n.treatment,
    nextSteps: n.nextSteps,
    corrections: n.corrections.map((c) => ({ id: c.id, text: c.text, when: hospitalTime(c.createdAt), author: personName(c.author) })),
  };
}

/* ------------------------------------------------------------------ reading */

/**
 * The notes a doctor or nurse sees on a record they may open: every signed note, plus
 * their own drafts (first). Other people's drafts stay hidden. The caller checks access.
 */
export async function listNotesForStaff(viewerId: string, patientId: string): Promise<StaffNote[]> {
  const rows = await getDb().visitNote.findMany({
    where: { patientId, OR: [{ signedAt: { not: null } }, { authorId: viewerId }] },
    select: noteSelect,
    orderBy: [{ signedAt: { sort: "desc", nulls: "first" } }, { updatedAt: "desc" }],
    take: 200,
  });
  return rows.map((n) => ({ ...shown(n), isMine: n.authorId === viewerId, appointmentId: n.appointmentId, stayId: n.stayId, departmentSlug: n.department }));
}

/** The patient's own signed notes, newest first. Drafts are never shown to patients. */
export async function listNotesForPatient(patientId: string): Promise<ShownNote[]> {
  const rows = await getDb().visitNote.findMany({ where: { patientId, signedAt: { not: null } }, select: noteSelect, orderBy: { signedAt: "desc" }, take: 500 });
  return rows.map(shown);
}

/** Checked-in visits of the last NOTE_VISIT_DAYS days that a note can be about. */
export async function noteVisitChoices(patientId: string): Promise<NoteVisitChoice[]> {
  const visits = await getDb().appointment.findMany({
    where: { patientId, status: "checked_in", startsAt: { gte: new Date(Date.now() - NOTE_VISIT_DAYS * DAY_MS) } },
    select: { id: true, startsAt: true, department: true, doctorId: true, doctor: author },
    orderBy: { startsAt: "desc" },
    take: 30,
  });
  return visits.map((v) => ({
    id: v.id,
    doctorId: v.doctorId,
    label: `${hospitalTime(v.startsAt)} · ${departmentName(v.department)} · ${personName(v.doctor)}`,
  }));
}

/* ------------------------------------------------------------------ writing */

export type NoteError = "NOT_CLINICAL" | "NO_ACCESS" | "BAD_VISIT" | "BAD_STAY" | "NOT_DOCTOR" | "LETTER_EXISTS" | "DEPARTMENT" | "NEED_SUMMARY" | "NOT_DRAFT" | "NOT_FOUND";
export type NoteResult = { ok: true; id: string; signed: boolean } | { ok: false; error: NoteError; message?: string };

/** Who to tell that a note is ready: the account linked to the record, if it can get email. */
async function patientToTell(patientId: string) {
  const record = await getDb().patient.findUnique({
    where: { id: patientId },
    select: { user: { select: { name: true, email: true, emailVerified: true, deletionRequestedAt: true } } },
  });
  const user = record?.user;
  return user && user.emailVerified && !user.deletionRequestedAt ? { name: user.name, email: user.email } : null;
}

/**
 * Saves a new or existing draft, and signs it when `sign` is set. Only the author changes a
 * draft; a signed note is never changed here (and the database refuses it too).
 * Returns who to email when the note was signed.
 */
export async function saveNote(viewer: Viewer, input: NoteValues, sign: boolean): Promise<NoteResult & { tell?: { name: string; email: string } | null }> {
  const role = clinicalRoleOf(viewer.roles);
  if (!role) return { ok: false, error: "NOT_CLINICAL" };
  const access = await getPatientAccess(viewer, input.patientId);
  if (!access) return { ok: false, error: "NO_ACCESS" };
  if (sign) {
    const problem = signProblem(input);
    if (problem) return { ok: false, error: "NEED_SUMMARY", message: problem };
  }

  const db = getDb();
  let visitDepartment: string | undefined;
  if (input.stayId) {
    // A discharge letter: written by a doctor, about an open or discharged stay of this patient.
    if (role !== "doctor") return { ok: false, error: "NOT_DOCTOR" };
    if (input.appointmentId) return { ok: false, error: "BAD_STAY" };
    const stay = await db.hospitalStay.findFirst({
      where: { id: input.stayId, patientId: input.patientId, status: { in: ["admitted", "discharged"] } },
      select: { ward: { select: { department: true } } },
    });
    if (!stay) return { ok: false, error: "BAD_STAY" };
    visitDepartment = stay.ward.department;
  }
  if (input.appointmentId) {
    const visit = await db.appointment.findFirst({ where: { id: input.appointmentId, patientId: input.patientId, status: "checked_in" }, select: { department: true } });
    if (!visit) return { ok: false, error: "BAD_VISIT" };
    visitDepartment = visit.department;
  }
  const department = noteDepartment({ visitDepartment, chosen: input.department, authorDepartments: viewer.departments });
  if (!department.ok) return { ok: false, error: "DEPARTMENT", message: department.error };

  const now = new Date();
  const content = {
    appointmentId: input.appointmentId ?? null,
    stayId: input.stayId ?? null,
    department: department.department,
    summary: input.summary,
    diagnosis: input.diagnosis,
    treatment: input.treatment,
    nextSteps: input.nextSteps,
    ...(sign ? { signedAt: now } : {}),
  };

  let id = input.noteId;
  try {
    if (id) {
      // Only the author's own draft, of this patient, still unsigned.
      const { count } = await db.visitNote.updateMany({ where: { id, authorId: viewer.id, patientId: input.patientId, signedAt: null }, data: content });
      if (count !== 1) return { ok: false, error: "NOT_DRAFT" };
    } else {
      id = (await db.visitNote.create({ data: { ...content, patientId: input.patientId, authorId: viewer.id, authorRole: role }, select: { id: true } })).id;
    }
  } catch (error) {
    // One discharge letter per stay (unique stayId): someone else already started it.
    if (input.stayId && dbRefusal(error) === "TAKEN") return { ok: false, error: "LETTER_EXISTS" };
    throw error;
  }

  await audit({
    action: sign ? "note.signed" : "note.draft_saved",
    actorId: viewer.id,
    actorRole: role,
    targetType: "patient",
    targetId: input.patientId,
    details: { noteId: id, basis: access.basis, ...(input.appointmentId ? { appointmentId: input.appointmentId } : {}), ...(input.stayId ? { stayId: input.stayId } : {}) },
  });
  return { ok: true, id, signed: sign, tell: sign ? await patientToTell(input.patientId) : null };
}

/** The author throws away their own draft. Signed notes cannot be deleted. */
export async function deleteDraft(viewer: Viewer, noteId: string): Promise<{ ok: true; patientId: string } | { ok: false; error: NoteError }> {
  const db = getDb();
  const note = await db.visitNote.findFirst({ where: { id: noteId, authorId: viewer.id, signedAt: null }, select: { patientId: true } });
  if (!note) return { ok: false, error: "NOT_DRAFT" };
  const { count } = await db.visitNote.deleteMany({ where: { id: noteId, authorId: viewer.id, signedAt: null } });
  if (count !== 1) return { ok: false, error: "NOT_DRAFT" };
  await audit({ action: "note.draft_deleted", actorId: viewer.id, actorRole: clinicalRoleOf(viewer.roles), targetType: "patient", targetId: note.patientId, details: { noteId } });
  return { ok: true, patientId: note.patientId };
}

/** The author adds a dated correction under their own signed note. The note itself stays as it was. */
export async function addCorrection(
  viewer: Viewer,
  noteId: string,
  text: string,
): Promise<{ ok: true; patientId: string; tell: { name: string; email: string } | null } | { ok: false; error: NoteError }> {
  const role = clinicalRoleOf(viewer.roles);
  if (!role) return { ok: false, error: "NOT_CLINICAL" };
  const db = getDb();
  const note = await db.visitNote.findFirst({ where: { id: noteId, authorId: viewer.id, signedAt: { not: null } }, select: { patientId: true } });
  if (!note) return { ok: false, error: "NOT_FOUND" };
  const access = await getPatientAccess(viewer, note.patientId);
  if (!access) return { ok: false, error: "NO_ACCESS" };
  const correction = await db.visitNoteCorrection.create({ data: { noteId, authorId: viewer.id, text }, select: { id: true } });
  await audit({
    action: "note.corrected",
    actorId: viewer.id,
    actorRole: role,
    targetType: "patient",
    targetId: note.patientId,
    details: { noteId, correctionId: correction.id, basis: access.basis },
  });
  return { ok: true, patientId: note.patientId, tell: await patientToTell(note.patientId) };
}
