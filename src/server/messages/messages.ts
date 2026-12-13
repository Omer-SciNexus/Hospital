import "server-only";
import { clinicalRoleOf, type ClinicalRole } from "@/config/access";
import { departmentsBySlug } from "@/config/departments";
import { MESSAGE_VISIT_DAYS, PATIENT_CONVERSATIONS_PER_DAY, PATIENT_MESSAGES_PER_HOUR, type MessageRole } from "@/config/messages";
import { roleLabels, type AccountRole } from "@/config/roles";
import { isUnread, patientDepartments, staffCanRead, waitsForAnswer } from "@/lib/messages/rules";
import type { ConversationRow, ConversationView } from "@/lib/messages/types";
import { audit } from "../audit";
import { getDb } from "../db";
import { hospitalTime } from "../hospital-time";
import { getPatientAccess, type Viewer } from "../patients/access";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const VIEW_LOG_GAP_MS = 30 * 60 * 1000;

/**
 * Who is using messages. A patient acts for their linked hospital record; doctors and nurses
 * act for their departments. A person who is both staff and patient uses messages as staff.
 */
export type MessageActor =
  | { kind: "patient"; userId: string; patientId: string }
  | { kind: "staff"; userId: string; role: ClinicalRole; viewer: Viewer };

export type MessageError = "NOT_ALLOWED" | "NO_RECORD" | "DEPARTMENT" | "NO_ACCESS" | "NOT_LINKED" | "TOO_MANY" | "NOT_FOUND";

/** Works out how this signed-in person uses messages, or null when they can't. */
export async function messageActor(user: { id: string; roles?: string[] | null; departments?: string[] | null }): Promise<MessageActor | null> {
  const roles = user.roles ?? [];
  const role = clinicalRoleOf(roles);
  if (role) return { kind: "staff", userId: user.id, role, viewer: { id: user.id, roles, departments: user.departments ?? [] } };
  if (!roles.includes("patient")) return null;
  const record = await getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true } });
  return record ? { kind: "patient", userId: user.id, patientId: record.id } : null;
}

const departmentName = (slug: string) => departmentsBySlug[slug]?.name ?? slug;
const roleOf = (a: MessageActor): MessageRole => (a.kind === "patient" ? "patient" : a.role);

/* ------------------------------------------------------------------ reading */

const rowSelect = {
  id: true,
  subject: true,
  department: true,
  lastMessageAt: true,
  lastAuthorRole: true,
  closedAt: true,
  patient: { select: { givenName: true, familyName: true, mrn: true } },
  messages: { select: { authorId: true }, orderBy: { createdAt: "desc" }, take: 1 },
} as const;

async function toRows(userId: string, list: Awaited<ReturnType<typeof findRows>>, staff: boolean): Promise<ConversationRow[]> {
  const reads = list.length
    ? await getDb().conversationRead.findMany({ where: { userId, conversationId: { in: list.map((c) => c.id) } }, select: { conversationId: true, readAt: true } })
    : [];
  const readAt = new Map(reads.map((r) => [r.conversationId, r.readAt]));
  return list.map((c) => ({
    id: c.id,
    subject: c.subject,
    department: departmentName(c.department),
    patient: staff ? { name: `${c.patient.givenName} ${c.patient.familyName}`, mrn: c.patient.mrn } : null,
    lastActivity: hospitalTime(c.lastMessageAt),
    waiting: waitsForAnswer(c),
    closed: !!c.closedAt,
    unread: isUnread({ lastMessageAt: c.lastMessageAt, lastFromMe: c.messages[0]?.authorId === userId, readAt: readAt.get(c.id) ?? null }),
  }));
}

function findRows(where: object) {
  return getDb().conversation.findMany({ where, select: rowSelect, orderBy: { lastMessageAt: "desc" }, take: 200 });
}

export type StaffFilter = "waiting" | "open" | "closed";

/** The patient's own conversations, or the conversations of a staff member's departments. */
export async function listConversations(actor: MessageActor, filter: StaffFilter = "waiting"): Promise<ConversationRow[]> {
  if (actor.kind === "patient") return toRows(actor.userId, await findRows({ patientId: actor.patientId }), false);
  const departments = { department: { in: actor.viewer.departments } };
  const where =
    filter === "waiting" ? { ...departments, closedAt: null, lastAuthorRole: "patient" } : filter === "open" ? { ...departments, closedAt: null } : { ...departments, closedAt: { not: null } };
  return toRows(actor.userId, await findRows(where), true);
}

/** On a patient record: this patient's conversations with the staff member's departments. */
export async function listConversationsForRecord(actor: MessageActor & { kind: "staff" }, patientId: string) {
  return toRows(actor.userId, await findRows({ patientId, department: { in: actor.viewer.departments } }), true);
}

/** How many conversations wait for an answer in a staff member's departments. */
export async function waitingCount(actor: MessageActor & { kind: "staff" }) {
  if (!actor.viewer.departments.length) return 0;
  return getDb().conversation.count({ where: { department: { in: actor.viewer.departments }, closedAt: null, lastAuthorRole: "patient" } });
}

/** May this person read (and answer) this conversation? */
function mayRead(actor: MessageActor, c: { patientId: string; department: string }) {
  return actor.kind === "patient" ? c.patientId === actor.patientId : staffCanRead(c.department, actor.viewer.departments);
}

/**
 * Opens one conversation and marks it read for this person. Staff views are logged,
 * because they show a patient's messages. Returns null when it does not exist or is not theirs.
 */
export async function openConversation(actor: MessageActor, id: string): Promise<ConversationView | null> {
  const db = getDb();
  const c = await db.conversation.findUnique({
    where: { id },
    select: {
      id: true,
      patientId: true,
      department: true,
      subject: true,
      closedAt: true,
      patient: { select: { givenName: true, familyName: true, mrn: true } },
      messages: {
        select: { id: true, authorId: true, authorRole: true, body: true, createdAt: true, author: { select: { name: true, doctorProfile: { select: { displayName: true } } } } },
        orderBy: { createdAt: "asc" },
        take: 1000,
      },
    },
  });
  if (!c || !mayRead(actor, c)) return null;

  const now = new Date();
  const key = { conversationId_userId: { conversationId: c.id, userId: actor.userId } };
  const before = await db.conversationRead.findUnique({ where: key, select: { readAt: true } });
  await db.conversationRead.upsert({ where: key, create: { conversationId: c.id, userId: actor.userId, readAt: now }, update: { readAt: now } });
  // The page looks for new messages every 30 seconds: log a view once per half hour, not every refresh.
  const seenLately = before && now.getTime() - before.readAt.getTime() < VIEW_LOG_GAP_MS;
  if (actor.kind === "staff" && !seenLately) {
    await audit({ action: "message.conversation_viewed", actorId: actor.userId, actorRole: actor.role, targetType: "patient", targetId: c.patientId, details: { conversationId: c.id, department: c.department } });
  }

  const patientName = `${c.patient.givenName} ${c.patient.familyName}`;
  return {
    id: c.id,
    subject: c.subject,
    department: departmentName(c.department),
    patient: actor.kind === "staff" ? { id: c.patientId, name: patientName, mrn: c.patient.mrn } : null,
    closed: !!c.closedAt,
    messages: c.messages.map((m) => {
      const mine = m.authorId === actor.userId;
      const fromPatient = m.authorRole === "patient";
      const writer = fromPatient
        ? actor.kind === "patient"
          ? "You"
          : `${patientName} · Patient`
        : `${m.author ? (m.author.doctorProfile?.displayName ?? m.author.name) : "Care team"} · ${roleLabels[m.authorRole as AccountRole] ?? m.authorRole}`;
      return { id: m.id, author: mine ? "You" : writer, mine, fromPatient, when: hospitalTime(m.createdAt), body: m.body };
    }),
  };
}

/* ------------------------------------------------------------------ writing */

/** Departments a patient can write to: caring for them now, or a visit in the last year or booked ahead. */
export async function departmentsForPatient(patientId: string) {
  const db = getDb();
  const [care, visits] = await Promise.all([
    db.departmentCare.findMany({ where: { patientId, endedAt: null }, select: { department: true } }),
    db.appointment.findMany({
      where: { patientId, status: { in: ["booked", "checked_in"] }, startsAt: { gte: new Date(Date.now() - MESSAGE_VISIT_DAYS * DAY_MS) } },
      select: { department: true },
      distinct: ["department"],
    }),
  ]);
  return patientDepartments({ care: care.map((c) => c.department), visits: visits.map((v) => v.department) });
}

/** The account that reads this record's messages, if it can get email. */
async function patientToTell(patientId: string) {
  const record = await getDb().patient.findUnique({
    where: { id: patientId },
    select: { user: { select: { name: true, email: true, emailVerified: true, deletionRequestedAt: true } } },
  });
  const user = record?.user;
  return user && user.emailVerified && !user.deletionRequestedAt ? { name: user.name, email: user.email } : null;
}

async function patientTooBusy(userId: string, newConversation: boolean) {
  const db = getDb();
  const now = Date.now();
  const [messages, conversations] = await Promise.all([
    db.message.count({ where: { authorId: userId, createdAt: { gte: new Date(now - HOUR_MS) } } }),
    newConversation ? db.conversation.count({ where: { startedById: userId, createdAt: { gte: new Date(now - DAY_MS) } } }) : Promise.resolve(0),
  ]);
  return messages >= PATIENT_MESSAGES_PER_HOUR || conversations >= PATIENT_CONVERSATIONS_PER_DAY;
}

type Tell = { name: string; email: string } | null;
export type StartResult = { ok: true; id: string; tell: Tell } | { ok: false; error: MessageError };

/**
 * Starts a conversation with its first message.
 * Patients: to a department that cares for them or saw them. Staff: from a record they may open
 * through their care team or department, in one of their own departments, to a patient with a linked account.
 */
export async function startConversation(actor: MessageActor, input: { patientId?: string; department: string; subject: string; body: string }): Promise<StartResult> {
  const db = getDb();
  let patientId: string;
  if (actor.kind === "patient") {
    patientId = actor.patientId;
    if (!(await departmentsForPatient(patientId)).includes(input.department)) return { ok: false, error: "DEPARTMENT" };
    if (await patientTooBusy(actor.userId, true)) return { ok: false, error: "TOO_MANY" };
  } else {
    if (!input.patientId) return { ok: false, error: "NOT_FOUND" };
    patientId = input.patientId;
    if (!actor.viewer.departments.includes(input.department)) return { ok: false, error: "DEPARTMENT" };
    const access = await getPatientAccess(actor.viewer, patientId);
    if (!access || access.basis === "emergency") return { ok: false, error: "NO_ACCESS" };
    const record = await db.patient.findUnique({ where: { id: patientId }, select: { userId: true } });
    if (!record?.userId) return { ok: false, error: "NOT_LINKED" };
  }

  const role = roleOf(actor);
  const conversation = await db.$transaction(async (tx) => {
    const created = await tx.conversation.create({
      data: { patientId, department: input.department, subject: input.subject, startedById: actor.userId, startedByRole: role, lastAuthorRole: role },
      select: { id: true, lastMessageAt: true },
    });
    await tx.message.create({ data: { conversationId: created.id, authorId: actor.userId, authorRole: role, body: input.body, createdAt: created.lastMessageAt } });
    await tx.conversationRead.create({ data: { conversationId: created.id, userId: actor.userId, readAt: created.lastMessageAt } });
    return created;
  });
  await audit({
    action: "message.conversation_started",
    actorId: actor.userId,
    actorRole: role,
    targetType: "patient",
    targetId: patientId,
    details: { conversationId: conversation.id, department: input.department },
  });
  return { ok: true, id: conversation.id, tell: actor.kind === "staff" ? await patientToTell(patientId) : null };
}

export type ReplyResult = { ok: true; tell: Tell } | { ok: false; error: MessageError };

/** Adds a message. A closed conversation opens again. Staff answers are emailed to the patient (without the text). */
export async function reply(actor: MessageActor, conversationId: string, body: string): Promise<ReplyResult> {
  const db = getDb();
  const c = await db.conversation.findUnique({ where: { id: conversationId }, select: { id: true, patientId: true, department: true } });
  if (!c || !mayRead(actor, c)) return { ok: false, error: "NOT_FOUND" };
  if (actor.kind === "patient" && (await patientTooBusy(actor.userId, false))) return { ok: false, error: "TOO_MANY" };

  const role = roleOf(actor);
  const now = new Date();
  await db.$transaction([
    db.message.create({ data: { conversationId: c.id, authorId: actor.userId, authorRole: role, body, createdAt: now } }),
    db.conversation.update({ where: { id: c.id }, data: { lastMessageAt: now, lastAuthorRole: role, closedAt: null, closedById: null } }),
    db.conversationRead.upsert({ where: { conversationId_userId: { conversationId: c.id, userId: actor.userId } }, create: { conversationId: c.id, userId: actor.userId, readAt: now }, update: { readAt: now } }),
  ]);
  await audit({ action: "message.sent", actorId: actor.userId, actorRole: role, targetType: "patient", targetId: c.patientId, details: { conversationId: c.id } });
  return { ok: true, tell: actor.kind === "staff" ? await patientToTell(c.patientId) : null };
}

/** Staff mark a conversation as done. It opens again when anyone writes. */
export async function closeConversation(actor: MessageActor, conversationId: string): Promise<{ ok: true } | { ok: false; error: MessageError }> {
  if (actor.kind !== "staff") return { ok: false, error: "NOT_ALLOWED" };
  const db = getDb();
  const c = await db.conversation.findUnique({ where: { id: conversationId }, select: { id: true, patientId: true, department: true } });
  if (!c || !mayRead(actor, c)) return { ok: false, error: "NOT_FOUND" };
  await db.conversation.updateMany({ where: { id: c.id, closedAt: null }, data: { closedAt: new Date(), closedById: actor.userId } });
  await audit({ action: "message.conversation_closed", actorId: actor.userId, actorRole: actor.role, targetType: "patient", targetId: c.patientId, details: { conversationId: c.id } });
  return { ok: true };
}

/** "Download my data": all conversations of the record, with every message. */
export async function exportConversations(patientId: string) {
  const list = await getDb().conversation.findMany({
    where: { patientId },
    select: {
      subject: true,
      department: true,
      createdAt: true,
      closedAt: true,
      messages: {
        select: { authorRole: true, body: true, createdAt: true, author: { select: { name: true, doctorProfile: { select: { displayName: true } } } } },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return list.map((c) => ({
    subject: c.subject,
    department: departmentName(c.department),
    started: c.createdAt,
    markedDone: c.closedAt,
    messages: c.messages.map((m) => ({
      from: m.authorRole === "patient" ? "You" : `${m.author ? (m.author.doctorProfile?.displayName ?? m.author.name) : "Care team"}, ${roleLabels[m.authorRole as AccountRole] ?? m.authorRole}`,
      sent: m.createdAt,
      text: m.body,
    })),
  }));
}
