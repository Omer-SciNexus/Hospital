import "server-only";
import { createHmac, randomInt } from "node:crypto";
import { z } from "zod";
import { ID_DOCUMENTS, LINK_ACCOUNT_MAX_FAILS_PER_DAY, LINK_CODE_HOURS, LINK_CODE_MAX_TRIES, type IdDocument } from "@/config/patients";
import { formatLinkCode, LINK_CODE_ALPHABET, LINK_CODE_LENGTH, normalizeLinkCode } from "@/lib/link-code";
import { Prisma } from "@/generated/prisma/client";
import { audit } from "../audit";
import { getDb } from "../db";
import { recordLinked, recordUnlinked } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";

const HOUR_MS = 60 * 60 * 1000;

/* ------------------------------------------------------------------ input rules */

/** "YYYY-MM-DD" from a date field → a date at midnight UTC (birth dates have no time zone). */
export const birthDateField = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Please enter the birth date")
  .transform((value, ctx) => {
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      ctx.addIssue({ code: "custom", message: "This date does not exist" });
      return z.NEVER;
    }
    if (date.getUTCFullYear() < 1900 || date.getTime() > Date.now()) {
      ctx.addIssue({ code: "custom", message: "Please check the birth date" });
      return z.NEVER;
    }
    return date;
  });

const nameField = (label: string) => z.string().trim().min(1, `Please enter the ${label}`).max(100, `The ${label} is too long`);

export const registerInputSchema = z.object({
  givenName: nameField("first name"),
  familyName: nameField("family name"),
  birthDate: birthDateField,
});

const mrnSearchSchema = z.object({ mrn: z.string().trim().toUpperCase().regex(/^AH\d{8}$/, "A hospital number looks like AH12345678") });
const nameSearchSchema = z.object({ familyName: z.string().trim().min(2, "Type at least 2 letters of the family name").max(100), birthDate: birthDateField });

export type SearchInput = z.input<typeof mrnSearchSchema> | z.input<typeof nameSearchSchema>;

/** Checks a search. Picks the rules by the fields given, so the error message fits the form. */
export function parseSearch(input: SearchInput) {
  return "mrn" in input ? mrnSearchSchema.safeParse(input) : nameSearchSchema.safeParse(input);
}

export const idDocumentField = z.enum(Object.keys(ID_DOCUMENTS) as [IdDocument, ...IdDocument[]], "Choose the ID document you checked");

/* ------------------------------------------------------------------ records */

const listFields = { id: true, mrn: true, givenName: true, familyName: true, birthDate: true, userId: true } as const;

/** Reception search: an exact hospital number, or family name (start of it) + birth date. At most 20 rows. */
export async function searchPatients(input: z.output<typeof mrnSearchSchema> | z.output<typeof nameSearchSchema>) {
  const where: Prisma.PatientWhereInput =
    "mrn" in input
      ? { mrn: input.mrn }
      : { familyName: { startsWith: input.familyName, mode: "insensitive" }, birthDate: input.birthDate };
  return getDb().patient.findMany({ where, select: listFields, orderBy: [{ familyName: "asc" }, { givenName: "asc" }], take: 20 });
}

/** "AH" + 8 random digits. Real hospitals would import their own numbers. */
function newMrn() {
  return `AH${String(randomInt(0, 100_000_000)).padStart(8, "0")}`;
}

export type RegisterResult = { ok: true; id: string } | { ok: false; error: "DUPLICATE"; existingId: string } | { ok: false; error: "FAILED" };

/** Adds a new patient record. Refuses when a record with the same name and birth date exists. */
export async function registerPatient(input: z.output<typeof registerInputSchema>, staffId: string): Promise<RegisterResult> {
  const db = getDb();
  const same = await db.patient.findFirst({
    where: {
      givenName: { equals: input.givenName, mode: "insensitive" },
      familyName: { equals: input.familyName, mode: "insensitive" },
      birthDate: input.birthDate,
    },
    select: { id: true },
  });
  if (same) return { ok: false, error: "DUPLICATE", existingId: same.id };

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const patient = await db.patient.create({ data: { ...input, mrn: newMrn(), createdById: staffId }, select: { id: true } });
      await audit({ action: "patient.registered", actorId: staffId, actorRole: "reception", targetType: "patient", targetId: patient.id });
      return { ok: true, id: patient.id };
    } catch (error) {
      // Hospital number already taken: try another one.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
  return { ok: false, error: "FAILED" };
}

/* ------------------------------------------------------------------ link codes */

/**
 * Keyed hash (HMAC-SHA-256 with the server secret). If the database ever leaked, the
 * codes could still not be found by trying every possible code offline.
 */
export function hashLinkCode(normalized: string) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`patient-link:${normalized}`).digest("hex");
}

function newLinkCode() {
  let code = "";
  for (let i = 0; i < LINK_CODE_LENGTH; i++) code += LINK_CODE_ALPHABET[randomInt(LINK_CODE_ALPHABET.length)];
  return code;
}

const openCode = (now = new Date()) =>
  ({ usedAt: null, revokedAt: null, expiresAt: { gt: now }, failedAttempts: { lt: LINK_CODE_MAX_TRIES } }) satisfies Prisma.PatientLinkCodeWhereInput;

export type CreateCodeResult = { ok: true; code: string; expiresAt: Date } | { ok: false; error: "NOT_FOUND" | "ALREADY_LINKED" };

/**
 * Reception checked the person's ID: makes a new code for the record. Older open codes
 * for the same record stop working. The code is returned once and never stored.
 */
export async function createLinkCode(patientId: string, idDocument: IdDocument, staffId: string): Promise<CreateCodeResult> {
  const db = getDb();
  const patient = await db.patient.findUnique({ where: { id: patientId }, select: { userId: true } });
  if (!patient) return { ok: false, error: "NOT_FOUND" };
  if (patient.userId) return { ok: false, error: "ALREADY_LINKED" };

  const now = new Date();
  const code = newLinkCode();
  const expiresAt = new Date(now.getTime() + LINK_CODE_HOURS * HOUR_MS);
  const created = await db.$transaction(async (tx) => {
    await tx.patientLinkCode.updateMany({ where: { patientId, ...openCode(now) }, data: { revokedAt: now } });
    return tx.patientLinkCode.create({ data: { patientId, codeHash: hashLinkCode(code), expiresAt, idDocument, createdById: staffId }, select: { id: true } });
  });
  await audit({
    action: "patient.link_code_created",
    actorId: staffId,
    actorRole: "reception",
    targetType: "patient",
    targetId: patientId,
    details: { codeId: created.id, idDocument },
  });
  return { ok: true, code: formatLinkCode(code), expiresAt };
}

/** Stops every open code for a record. Returns how many were stopped. */
export async function revokeLinkCodes(patientId: string, staffId: string) {
  const { count } = await getDb().patientLinkCode.updateMany({ where: { patientId, ...openCode() }, data: { revokedAt: new Date() } });
  if (count > 0) await audit({ action: "patient.link_code_revoked", actorId: staffId, actorRole: "reception", targetType: "patient", targetId: patientId });
  return count;
}

export type RedeemError = "BLOCKED" | "BAD_CODE" | "ALREADY_LINKED" | "RECORD_TAKEN" | "OWN_CODE";
export type RedeemResult = { ok: true } | { ok: false; error: RedeemError };

async function failedToday(userId: string) {
  return getDb().auditEvent.count({ where: { action: "patient.link_failed", actorId: userId, at: { gt: new Date(Date.now() - 24 * HOUR_MS) } } });
}

async function fail(userId: string, error: RedeemError, reason: string, patientId?: string): Promise<RedeemResult> {
  await audit({ action: "patient.link_failed", actorId: userId, targetType: patientId ? "patient" : undefined, targetId: patientId, details: { reason } });
  return { ok: false, error };
}

class LinkRaceLost extends Error {
  constructor(readonly error: RedeemError) {
    super(error);
  }
}

/**
 * The patient types the code from reception and their birth date. On success their
 * account is linked to the record and they get an email about it.
 * A wrong code and a wrong birth date give the same answer, so neither can be guessed apart.
 */
export async function redeemLinkCode(input: { code: string; birthDate: Date; user: { id: string; name: string; email: string } }): Promise<RedeemResult> {
  const { user } = input;
  const db = getDb();

  if (await db.patient.findUnique({ where: { userId: user.id }, select: { id: true } })) return { ok: false, error: "ALREADY_LINKED" };
  if ((await failedToday(user.id)) >= LINK_ACCOUNT_MAX_FAILS_PER_DAY) return { ok: false, error: "BLOCKED" };

  const normalized = normalizeLinkCode(input.code);
  if (!normalized) return fail(user.id, "BAD_CODE", "format");

  const now = new Date();
  const linkCode = await db.patientLinkCode.findFirst({
    where: { codeHash: hashLinkCode(normalized), ...openCode(now) },
    select: { id: true, patientId: true, createdById: true, patient: { select: { birthDate: true, userId: true } } },
  });
  if (!linkCode) return fail(user.id, "BAD_CODE", "unknown_code");

  if (linkCode.patient.birthDate.toISOString().slice(0, 10) !== input.birthDate.toISOString().slice(0, 10)) {
    await db.patientLinkCode.update({ where: { id: linkCode.id }, data: { failedAttempts: { increment: 1 } } });
    return fail(user.id, "BAD_CODE", "birth_date", linkCode.patientId);
  }
  // Staff may not link a record using a code they made themselves.
  if (linkCode.createdById === user.id) return fail(user.id, "OWN_CODE", "own_code", linkCode.patientId);
  if (linkCode.patient.userId) return fail(user.id, "RECORD_TAKEN", "record_taken", linkCode.patientId);

  // One transaction: the code is used up and the record is linked, or nothing changes.
  try {
    await db.$transaction(async (tx) => {
      const used = await tx.patientLinkCode.updateMany({ where: { id: linkCode.id, ...openCode(new Date()) }, data: { usedAt: new Date(), usedById: user.id } });
      if (used.count !== 1) throw new LinkRaceLost("BAD_CODE");
      const linked = await tx.patient.updateMany({ where: { id: linkCode.patientId, userId: null }, data: { userId: user.id, linkedAt: new Date() } });
      if (linked.count !== 1) throw new LinkRaceLost("RECORD_TAKEN");
      // Visits booked before the link now belong to the record too.
      await tx.appointment.updateMany({ where: { userId: user.id, patientId: null }, data: { patientId: linkCode.patientId } });
    });
  } catch (error) {
    if (error instanceof LinkRaceLost) return fail(user.id, error.error, "race", linkCode.patientId);
    // userId is unique: this account was linked to another record at the same moment.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { ok: false, error: "ALREADY_LINKED" };
    throw error;
  }

  await audit({ action: "patient.account_linked", actorId: user.id, targetType: "patient", targetId: linkCode.patientId, details: { codeId: linkCode.id } });
  await sendEmail(user.email, recordLinked(user.name)).catch(() => {});
  return { ok: true };
}

/** Reception removes a wrong or unwanted link. The reason is kept in the audit trail; the person gets an email. */
export async function unlinkAccount(patientId: string, reason: string, staffId: string) {
  const db = getDb();
  const patient = await db.patient.findUnique({ where: { id: patientId }, select: { userId: true, user: { select: { name: true, email: true } } } });
  if (!patient?.userId) return false;
  const { count } = await db.patient.updateMany({ where: { id: patientId, userId: patient.userId }, data: { userId: null, linkedAt: null } });
  if (count !== 1) return false;
  // A wrong link: the account's visits were never this patient's.
  await db.appointment.updateMany({ where: { userId: patient.userId, patientId }, data: { patientId: null } });
  await audit({
    action: "patient.account_unlinked",
    actorId: staffId,
    actorRole: "reception",
    targetType: "patient",
    targetId: patientId,
    details: { userId: patient.userId, reason },
  });
  if (patient.user) await sendEmail(patient.user.email, recordUnlinked(patient.user.name)).catch(() => {});
  return true;
}
