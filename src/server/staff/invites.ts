import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { departmentsBySlug } from "@/config/departments";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/config/password";
import { roleLabels, STAFF_INVITE_DAYS, STAFF_ROLES } from "@/config/roles";
import { audit } from "../audit";
import { getDb } from "../db";
import { staffInvite } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { isPasswordLeaked } from "../security/leaked-passwords";

const DAY_MS = 24 * 60 * 60 * 1000;

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export const inviteInputSchema = z.object({
  email: z.email("Please enter a valid email").trim().toLowerCase(),
  roles: z.array(z.enum(STAFF_ROLES)).min(1, "Choose at least one role"),
  departments: z
    .array(z.string())
    .default([])
    .refine((list) => list.every((slug) => slug in departmentsBySlug), "Unknown department"),
});

export type InviteInput = z.input<typeof inviteInputSchema>;

/**
 * Makes an invite and emails the link. Older open invites for the same email
 * stop working. Returns the link too, for the command-line script.
 */
export async function createStaffInvite(input: InviteInput, invitedById: string | null) {
  const data = inviteInputSchema.parse(input);
  const db = getDb();
  const now = new Date();

  await db.staffInvite.updateMany({ where: { email: data.email, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } });

  const token = randomBytes(32).toString("base64url");
  const invite = await db.staffInvite.create({
    data: { ...data, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + STAFF_INVITE_DAYS * DAY_MS), invitedById },
  });

  const url = `${serverEnv.NEXT_PUBLIC_SITE_URL}/staff/join?token=${token}`;
  await audit({ action: "staff.invite_created", actorId: invitedById, targetType: "staff_invite", targetId: invite.id, details: { roles: data.roles.join(",") } });
  await sendEmail(data.email, staffInvite(data.roles.map((r) => roleLabels[r]).join(", "), url, STAFF_INVITE_DAYS));
  return { invite, url };
}

/** The invite behind a link, if it can still be used. */
export async function findOpenInvite(token: string) {
  if (!token || token.length > 200) return null;
  return getDb().staffInvite.findFirst({
    where: { tokenHash: hashToken(token), acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
  });
}

export type AcceptResult =
  | { ok: true; created: boolean }
  | { ok: false; error: "INVALID_INVITE" | "SIGN_IN_FIRST" | "WRONG_ACCOUNT" | "PASSWORD_COMPROMISED" | "PASSWORD_CHECK_UNAVAILABLE" | "PASSWORD_INVALID" | "FAILED" };

/** Claims the invite so that one link can only ever be used once. */
async function claim(inviteId: string) {
  const { count } = await getDb().staffInvite.updateMany({
    where: { id: inviteId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    data: { acceptedAt: new Date() },
  });
  return count === 1;
}

/**
 * Uses an invite.
 * - New email: creates the staff account with the given name and password.
 * - Email that already has an account (for example a patient who also works here):
 *   the person must be signed in as that account; the roles are then added to it.
 */
export async function acceptStaffInvite(input: { token: string; name?: string; password?: string; signedInUserId?: string | null }): Promise<AcceptResult> {
  const invite = await findOpenInvite(input.token);
  if (!invite) return { ok: false, error: "INVALID_INVITE" };
  const db = getDb();
  const existing = await db.user.findUnique({ where: { email: invite.email }, select: { id: true, roles: true, departments: true } });

  if (existing) {
    if (!input.signedInUserId) return { ok: false, error: "SIGN_IN_FIRST" };
    if (input.signedInUserId !== existing.id) return { ok: false, error: "WRONG_ACCOUNT" };
    if (!(await claim(invite.id))) return { ok: false, error: "INVALID_INVITE" };
    await db.user.update({
      where: { id: existing.id },
      data: {
        roles: [...new Set([...existing.roles, ...invite.roles])],
        departments: [...new Set([...existing.departments, ...invite.departments])],
      },
    });
    // Sign out everywhere: the next sign-in goes through the staff rules (two-step login).
    await db.session.deleteMany({ where: { userId: existing.id } });
    await audit({ action: "staff.invite_accepted", actorId: existing.id, targetType: "staff_invite", targetId: invite.id, details: { existingAccount: true } });
    return { ok: true, created: false };
  }

  const name = input.name?.trim() ?? "";
  const password = input.password ?? "";
  if (name.length < 2 || password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) return { ok: false, error: "PASSWORD_INVALID" };

  // Same rules as sign-up: leaked passwords are refused, same hash format (scrypt).
  try {
    if (await isPasswordLeaked(password)) return { ok: false, error: "PASSWORD_COMPROMISED" };
  } catch {
    return { ok: false, error: "PASSWORD_CHECK_UNAVAILABLE" };
  }
  const hash = await hashPassword(password);

  // One transaction: the invite is used up, and the account exists with its password, or nothing changes.
  const userId = randomBytes(24).toString("base64url");
  try {
    await db.$transaction(async (tx) => {
      const { count } = await tx.staffInvite.updateMany({
        where: { id: invite.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (count !== 1) throw new InviteGone();
      await tx.user.create({
        data: {
          id: userId,
          email: invite.email,
          name,
          // The invite link reached this inbox, which proves the email.
          emailVerified: true,
          roles: invite.roles,
          departments: invite.departments,
          accounts: { create: { id: randomBytes(24).toString("base64url"), providerId: "credential", accountId: userId, password: hash } },
        },
      });
    });
  } catch (error) {
    if (error instanceof InviteGone) return { ok: false, error: "INVALID_INVITE" };
    console.error("Staff invite: account not created:", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "FAILED" };
  }
  await audit({ action: "staff.invite_accepted", actorId: userId, targetType: "staff_invite", targetId: invite.id, details: { existingAccount: false } });
  return { ok: true, created: true };
}

class InviteGone extends Error {}
