import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_MODE } from "@/config/demo";
import { getAuth } from "./auth";

/** The signed-in person for this request, or null. Checked against the database. */
export const getSession = cache(async () => {
  if (DEMO_MODE) return null;
  return getAuth().api.getSession({ headers: await headers() });
});

export type SignedIn = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/** Sends visitors who are not signed in to the sign-in page, then back to `returnTo`. */
export async function requireSession(returnTo = "/dashboard"): Promise<SignedIn> {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(returnTo)}`);
  return session;
}
