import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LogIn } from "lucide-react";
import { AcceptInvite } from "@/components/auth/account/accept-invite";
import { FormError } from "@/components/auth/account/shared";
import { DEMO_MODE } from "@/config/demo";
import { roleLabels } from "@/config/roles";
import { Button } from "@/components/ui/button";
import { getDb } from "@/server/db";
import { getSession } from "@/server/session";
import { findOpenInvite } from "@/server/staff/invites";

export const metadata: Metadata = { title: "Join the staff" };

export default async function JoinStaffPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  if (DEMO_MODE) notFound();
  const { token = "" } = await searchParams;
  const invite = await findOpenInvite(token);

  if (!invite) {
    return (
      <div>
        <h1 className="text-3xl font-extrabold sm:text-4xl">This invite no longer works</h1>
        <div className="mt-6">
          <FormError message="It has expired, was cancelled, or was already used. Please ask an admin for a new invite." />
        </div>
      </div>
    );
  }

  const roles = invite.roles.map((r) => roleLabels[r as keyof typeof roleLabels] ?? r).join(", ");
  const [existing, session] = await Promise.all([
    getDb().user.findUnique({ where: { email: invite.email }, select: { id: true } }),
    getSession(),
  ]);
  const signedInHere = !!existing && session?.user.id === existing.id;

  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">Join the staff</h1>
      <p className="mt-2 text-muted-foreground">
        Invite for <span className="font-semibold text-foreground">{invite.email}</span> · {roles}
      </p>
      {existing && !signedInHere ? (
        <div className="mt-8 space-y-4">
          <p className="text-sm text-muted-foreground">
            This email already has an account. Sign in with it first, then come back to this link to add the staff roles.
          </p>
          <Button asChild size="lg" className="w-full">
            <Link href={`/sign-in?next=${encodeURIComponent(`/staff/join?token=${token}`)}`}>
              <LogIn aria-hidden /> Sign in
            </Link>
          </Button>
        </div>
      ) : (
        <AcceptInvite token={token} existingAccount={signedInHere} />
      )}
    </div>
  );
}
