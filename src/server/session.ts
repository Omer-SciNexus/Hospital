import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { DEMO_MODE } from "@/config/demo";
import { hasRole, isStaff, type AccountRole } from "@/config/roles";
import { getAuth } from "./auth";

/** The signed-in person for this request, or null. Checked against the database. */
export const getSession = cache(async () => {
  if (DEMO_MODE) return null;
  return getAuth().api.getSession({ headers: await headers() });
});

export type SignedIn = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/** Staff must have two-step login on before they can use anything else. */
export function needsTwoFactorSetup(user: SignedIn["user"]) {
  return isStaff(user.roles) && !user.twoFactorEnabled;
}

/**
 * Sends visitors who are not signed in to the sign-in page, then back to `returnTo`.
 * Staff without two-step login go to set it up first.
 */
export async function requireSession(returnTo = "/dashboard", { allowWithoutTwoFactor = false } = {}): Promise<SignedIn> {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(returnTo)}`);
  if (!allowWithoutTwoFactor && needsTwoFactorSetup(session.user)) redirect(`/two-factor/setup?next=${encodeURIComponent(returnTo)}`);
  return session;
}

/** Like requireSession, and the person must have at least one of `roles`. Others get a plain 404. */
export async function requireAnyRole(roles: readonly AccountRole[], returnTo: string): Promise<SignedIn> {
  const session = await requireSession(returnTo);
  if (!roles.some((role) => hasRole(session.user.roles, role))) notFound();
  return session;
}

/** Like requireSession, and the person must have `role`. Others get a plain 404. */
export async function requireRole(role: AccountRole, returnTo: string): Promise<SignedIn> {
  const session = await requireSession(returnTo);
  if (!hasRole(session.user.roles, role)) notFound();
  return session;
}
