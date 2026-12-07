"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { departmentsBySlug } from "@/config/departments";
import { STAFF_ROLES } from "@/config/roles";
import { audit } from "../audit";
import { getDb } from "../db";
import { accountDisabled, twoFactorWasReset } from "../emails";
import { sendEmail } from "../mail";
import { getSession, requireRole } from "../session";
import { acceptStaffInvite, createStaffInvite, inviteInputSchema, type AcceptResult, type InviteInput } from "./invites";

export type ActionResult = { ok: true } | { ok: false; error: string };

const PAGE = "/dashboard/staff";
const userId = z.string().min(1).max(100);

async function requireAdmin() {
  const { user } = await requireRole("admin", PAGE);
  return user;
}

function fail(error: string): ActionResult {
  return { ok: false, error };
}

export async function inviteStaff(input: InviteInput): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = inviteInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Please check the form");
  const already = await getDb().user.findUnique({ where: { email: parsed.data.email }, select: { roles: true } });
  if (already?.roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r))) {
    return fail("This person already has a staff account. Change their roles in the list instead.");
  }
  try {
    await createStaffInvite(parsed.data, admin.id);
  } catch (error) {
    console.error("Staff invite failed:", error instanceof Error ? error.name : "unknown");
    return fail("The invite email could not be sent. Please try again.");
  }
  revalidatePath(PAGE);
  return { ok: true };
}

export async function revokeInvite(inviteId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const { count } = await getDb().staffInvite.updateMany({
    where: { id: z.uuid().parse(inviteId), acceptedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) return fail("This invite was already used or cancelled.");
  await audit({ action: "staff.invite_revoked", actorId: admin.id, targetType: "staff_invite", targetId: inviteId });
  revalidatePath(PAGE);
  return { ok: true };
}

const accessSchema = z.object({
  userId,
  roles: z.array(z.enum(STAFF_ROLES)).min(1, "Choose at least one role"),
  departments: z.array(z.string()).refine((list) => list.every((slug) => slug in departmentsBySlug), "Unknown department"),
});

/** Changes a staff member's roles and departments. A patient role they also have is kept. */
export async function updateStaffAccess(input: z.input<typeof accessSchema>): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = accessSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Please check the form");
  const { roles, departments } = parsed.data;
  if (parsed.data.userId === admin.id && !roles.includes("admin")) return fail("You cannot remove your own admin role.");

  const db = getDb();
  const target = await db.user.findUnique({ where: { id: parsed.data.userId }, select: { roles: true } });
  if (!target) return fail("Account not found.");
  const keepPatient = target.roles.includes("patient") ? ["patient"] : [];
  await db.user.update({ where: { id: parsed.data.userId }, data: { roles: [...keepPatient, ...roles], departments } });
  // New rights apply from the next sign-in; ending sessions makes that now.
  await db.session.deleteMany({ where: { userId: parsed.data.userId } });
  await audit({
    action: "staff.access_changed",
    actorId: admin.id,
    targetType: "user",
    targetId: parsed.data.userId,
    details: { roles: roles.join(","), departments: departments.join(",") },
  });
  revalidatePath(PAGE);
  return { ok: true };
}

export async function setAccountDisabled(targetId: string, disabled: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  const id = userId.parse(targetId);
  if (id === admin.id) return fail("You cannot switch off your own account.");
  const db = getDb();
  const user = await db.user.update({ where: { id }, data: { disabledAt: disabled ? new Date() : null }, select: { email: true, name: true } }).catch(() => null);
  if (!user) return fail("Account not found.");
  if (disabled) await db.session.deleteMany({ where: { userId: id } });
  await audit({ action: disabled ? "staff.account_disabled" : "staff.account_enabled", actorId: admin.id, targetType: "user", targetId: id });
  if (disabled) await sendEmail(user.email, accountDisabled(user.name)).catch(() => {});
  revalidatePath(PAGE);
  return { ok: true };
}

/** For a lost phone: removes the authenticator. The person sets it up again at the next sign-in. */
export async function resetTwoFactor(targetId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const id = userId.parse(targetId);
  if (id === admin.id) return fail("Ask another admin to reset your own two-step login.");
  const db = getDb();
  const user = await db.$transaction(async (tx) => {
    await tx.twoFactor.deleteMany({ where: { userId: id } });
    await tx.session.deleteMany({ where: { userId: id } });
    return tx.user.update({ where: { id }, data: { twoFactorEnabled: false }, select: { email: true, name: true } }).catch(() => null);
  });
  if (!user) return fail("Account not found.");
  await audit({ action: "staff.two_factor_reset", actorId: admin.id, targetType: "user", targetId: id });
  await sendEmail(user.email, twoFactorWasReset(user.name)).catch(() => {});
  revalidatePath(PAGE);
  return { ok: true };
}

/** Public: used from the invite link. */
export async function acceptInvite(input: { token: string; name?: string; password?: string }): Promise<AcceptResult> {
  const session = await getSession();
  return acceptStaffInvite({ ...input, signedInUserId: session?.user.id ?? null });
}
