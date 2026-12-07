"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "../audit";
import { getDb } from "../db";
import { requireSession } from "../session";

type Done = { ok: true } | { ok: false; error: string };

const SETTINGS = "/dashboard/settings";
const sessionId = z.string().min(1).max(200);

/** Signs out one of your other browsers. */
export async function signOutOtherSession(id: string): Promise<Done> {
  const { user, session } = await requireSession(SETTINGS);
  const parsed = sessionId.safeParse(id);
  if (!parsed.success) return { ok: false, error: "This session has already ended." };
  if (parsed.data === session.id) return { ok: false, error: "To end this session, use “Sign out”." };
  // userId in the filter: nobody can end someone else's session.
  const { count } = await getDb().session.deleteMany({ where: { id: parsed.data, userId: user.id } });
  if (count === 0) return { ok: false, error: "This session has already ended." };
  await audit({ action: "auth.session_revoked", actorId: user.id, targetType: "session", targetId: parsed.data });
  revalidatePath(SETTINGS);
  return { ok: true };
}

/** Signs out every browser except this one. */
export async function signOutEverywhereElse(): Promise<Done> {
  const { user, session } = await requireSession(SETTINGS);
  const { count } = await getDb().session.deleteMany({ where: { userId: user.id, id: { not: session.id } } });
  await audit({ action: "auth.signed_out_everywhere", actorId: user.id, targetType: "user", targetId: user.id, details: { sessions: count } });
  revalidatePath(SETTINGS);
  return { ok: true };
}
