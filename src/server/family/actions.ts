"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { PATIENT_CHANGE_HOURS } from "@/config/booking";
import { hasRole } from "@/config/roles";
import { patientCanChange } from "@/lib/booking/slots";
import type { OpenPage } from "@/lib/open-page";
import { inviteSchema, receptionGrantSchema, type InviteInput, type ReceptionGrantInput } from "@/lib/family/rules";
import { audit } from "../audit";
import { visitInfo } from "../booking/visits";
import { getDb } from "../db";
import { visitCancelled, visitCancelledForFamily } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { requireRole, requireSession } from "../session";
import { acceptInvite, endAccess, familyUrl, grantByReception, inviteFamily, myAccess, type FamilyError } from "./family";

type Fail = { ok: false; error: string };
type Done = { ok: true } | Fail;
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";
const FAMILY = "/dashboard/family";

const MESSAGES: Record<FamilyError, string> = {
  NO_RECORD: "Link your hospital record first. Then you can invite family members to it.",
  TOO_YOUNG: "Family access for young people is set up by our reception. Please ask at the desk.",
  OWN_EMAIL: "That is your own email address. Please enter the family member's address.",
  ALREADY: "This person already has access, or an invite is waiting.",
  TOO_MANY_PEOPLE: "Up to 5 people can have access. End one first.",
  TOO_MANY_INVITES: "You sent many invites today. Please try again tomorrow.",
  NOT_FOUND: "We could not find that access. It may have ended.",
  INVITE_EXPIRED: "This invite is no longer valid. Ask for a new one.",
  WRONG_ACCOUNT: "This invite was sent to another email address. Sign in with that address to accept it.",
  EMAIL_NOT_CONFIRMED: "Please confirm your email address first.",
  OWN_RECORD: "This is your own record.",
  NOT_PATIENT_ACCOUNT: "Staff accounts can't hold family access. Please use a personal patient account.",
};

/* ------------------------------------------------------------------ patients */

export async function inviteFamilyMember(input: InviteInput): Promise<Done> {
  const { user } = await requireSession(FAMILY);
  if (!hasRole(user.roles, "patient")) return fail(MESSAGES.NOT_PATIENT_ACCOUNT);
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await inviteFamily({ userId: user.id, name: user.name, email: user.email }, parsed.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(FAMILY);
  return { ok: true };
}

/** Ends an access: the patient for their own record, or the family member for their own access. */
export async function endFamilyAccess(accessId: string, as: "patient" | "family_member"): Promise<Done> {
  const { user } = await requireSession(FAMILY);
  const id = z.uuid().safeParse(accessId);
  if (!id.success || (as !== "patient" && as !== "family_member")) return fail(MESSAGES.NOT_FOUND);
  const result = await endAccess({ kind: as, userId: user.id }, id.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(FAMILY);
  return { ok: true };
}

/** Accepts an invite. On success the browser opens the person's page (openPage). */
export async function acceptFamilyInvite(token: string): Promise<OpenPage | Fail> {
  const { user } = await requireSession(FAMILY);
  const result = await acceptInvite({ id: user.id, email: user.email, emailVerified: user.emailVerified, roles: user.roles ?? [] }, String(token));
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(FAMILY);
  return { ok: true, url: `${FAMILY}/${result.id}` };
}

/** A family member with "see and act" cancels a visit of the person, up to PATIENT_CHANGE_HOURS before. */
export async function cancelVisitForFamily(accessId: string, visitId: string): Promise<Done> {
  const { user } = await requireSession(FAMILY);
  if (!z.uuid().safeParse(accessId).success || !z.uuid().safeParse(visitId).success) return fail("We could not find that visit.");
  const access = await myAccess(user.id, accessId);
  if (!access || access.level !== "act") return fail(MESSAGES.NOT_FOUND);
  const db = getDb();
  const owner = access.patient.userId;
  const visit = await db.appointment.findFirst({
    where: { id: visitId, status: "booked", OR: [{ patientId: access.patientId }, ...(owner ? [{ userId: owner }] : [])] },
    select: { id: true, ref: true, startsAt: true, user: { select: { name: true, email: true } } },
  });
  if (!visit) return fail("We could not find that visit. It may already be cancelled.");
  if (!patientCanChange(visit.startsAt)) return fail(`Visits can be cancelled online until ${PATIENT_CHANGE_HOURS} hours before. Please call us.`);
  const { count } = await db.appointment.updateMany({
    where: { id: visit.id, status: "booked" },
    data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "family", cancelledById: user.id },
  });
  if (count !== 1) return fail("We could not find that visit. It may already be cancelled.");
  await audit({ action: "appointment.cancelled", actorId: user.id, actorRole: "family", targetType: "appointment", targetId: visit.id, details: { by: "family", accessId } });
  const info = visitInfo(visit);
  const bookUrl = `${serverEnv.NEXT_PUBLIC_SITE_URL}/doctors`;
  after(async () => {
    await sendEmail(user.email, visitCancelledForFamily(user.name, info, familyUrl(`/${accessId}`))).catch(() => {});
    if (visit.user) await sendEmail(visit.user.email, visitCancelled(visit.user.name, info, null, bookUrl)).catch(() => {});
  });
  revalidatePath(`${FAMILY}/${accessId}`);
  revalidatePath("/dashboard/appointments");
  return { ok: true };
}

/* ------------------------------------------------------------------ reception */

export async function grantFamilyAtReception(input: ReceptionGrantInput): Promise<Done> {
  const { user } = await requireRole("reception", "/dashboard/reception");
  const parsed = receptionGrantSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { patientId, proof, ...rest } = parsed.data;
  const result = await grantByReception(user.id, patientId, { ...rest, proof });
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(`/dashboard/reception/${patientId}`);
  return { ok: true };
}

export async function endFamilyAtReception(accessId: string): Promise<Done> {
  const { user } = await requireRole("reception", "/dashboard/reception");
  const id = z.uuid().safeParse(accessId);
  if (!id.success) return fail(MESSAGES.NOT_FOUND);
  const result = await endAccess({ kind: "reception", userId: user.id }, id.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(`/dashboard/reception/${result.patientId}`);
  return { ok: true };
}
