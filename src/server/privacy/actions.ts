"use server";

import { revalidatePath } from "next/cache";
import { verifyPassword } from "better-auth/crypto";
import { z } from "zod";
import { hasRole, isStaff } from "@/config/roles";
import { changedContactGroups, contactDetailsSchema, type ContactDetailsInput } from "@/lib/contact-details";
import { audit } from "../audit";
import { getDb } from "../db";
import { requireSession } from "../session";
import { scheduleDeletion } from "./deletion";
import { getContactDetails, toContactRow } from "./profile";

type Done = { ok: true } | { ok: false; error: string };
const HOUR_MS = 60 * 60 * 1000;

/* ------------------------------------------------------------------ my profile */

export async function saveContactDetails(input: ContactDetailsInput): Promise<Done> {
  const { user } = await requireSession("/dashboard/profile");
  if (!hasRole(user.roles, "patient")) return { ok: false, error: "Only patients keep contact details here." };
  const parsed = contactDetailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };

  const before = await getContactDetails(user.id);
  const changed = changedContactGroups(before, parsed.data);
  if (changed.length === 0) return { ok: true };
  const row = toContactRow(parsed.data);
  await getDb().contactDetails.upsert({ where: { userId: user.id }, create: { userId: user.id, ...row }, update: row });
  // Which parts changed, never the values.
  await audit({ action: "profile.contact_updated", actorId: user.id, targetType: "user", targetId: user.id, details: { changed: changed.join(",") } });
  revalidatePath("/dashboard/profile");
  return { ok: true };
}

/* ------------------------------------------------------------------ delete my account */

const deleteInput = z.object({
  password: z.string().min(1, "Please enter your password").max(200),
  understood: z.literal(true, "Please confirm that you understand what is deleted"),
});

/**
 * Closes the account now and deletes it after the waiting time. Needs the password,
 * so a session left open on a shared computer is not enough.
 */
export async function deleteMyAccount(input: z.input<typeof deleteInput>): Promise<Done> {
  const { user } = await requireSession("/dashboard/privacy");
  if (isStaff(user.roles)) return { ok: false, error: "Staff accounts are closed by an admin. Please ask an admin." };
  const parsed = deleteInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };

  const db = getDb();
  const wrong = await db.auditEvent.count({ where: { action: "account.deletion_wrong_password", actorId: user.id, at: { gt: new Date(Date.now() - HOUR_MS) } } });
  if (wrong >= 5) return { ok: false, error: "Too many wrong passwords. Please try again in an hour." };
  const account = await db.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { password: true } });
  if (!account?.password || !(await verifyPassword({ hash: account.password, password: parsed.data.password }))) {
    await audit({ action: "account.deletion_wrong_password", actorId: user.id, targetType: "user", targetId: user.id });
    return { ok: false, error: "Your password is not right." };
  }

  await scheduleDeletion({ id: user.id, name: user.name, email: user.email });
  return { ok: true };
}
