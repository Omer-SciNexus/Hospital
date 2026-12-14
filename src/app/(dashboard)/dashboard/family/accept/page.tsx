import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { AcceptButton } from "@/components/family/family-forms";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/config/demo";
import { FAMILY_LEVELS, FAMILY_RELATIONS, type FamilyLevel, type FamilyRelation } from "@/config/family";
import { findInvite } from "@/server/family/family";
import { requireSession } from "@/server/session";

export const metadata: Metadata = { title: "Accept family access" };

type Props = { searchParams: Promise<{ token?: string }> };

/** Opened from the invite email. The person signs in first (the link brings them back here). */
export default async function Page({ searchParams }: Props) {
  if (DEMO_MODE) notFound();
  const token = String((await searchParams).token ?? "");
  const { user } = await requireSession(`/dashboard/family/accept?token=${encodeURIComponent(token)}`);
  const invite = await findInvite(token);

  if (!invite) {
    return (
      <div className="max-w-2xl">
        <PageHeader eyebrow="Family access" title="This invite is no longer valid" description="It may have expired, been used, or been cancelled. Ask the person (or our reception) for a new one." />
        <Button asChild variant="soft">
          <Link href="/dashboard/family">Go to family access</Link>
        </Button>
      </div>
    );
  }

  const name = `${invite.patient.givenName} ${invite.patient.familyName}`;
  const level = FAMILY_LEVELS[invite.level as FamilyLevel];
  const wrongAccount = invite.inviteEmail !== user.email.toLowerCase();
  return (
    <div className="max-w-2xl">
      <PageHeader eyebrow="Family access" title={`Family access to ${name}'s record`} description="Please check the details before you accept." />
      <Panel title="What you get">
        <ul className="space-y-1 text-sm">
          <li>
            <span className="font-semibold">Relationship:</span> {FAMILY_RELATIONS[invite.relation as FamilyRelation] ?? invite.relation}
          </li>
          <li>
            <span className="font-semibold">{level?.label}:</span> {level?.description}
          </li>
          {invite.endsAt && (
            <li>
              <span className="font-semibold">Ends:</span> on the 16th birthday
            </li>
          )}
        </ul>
        <p className="mt-4 text-sm text-muted-foreground">
          What you open and do is logged, and {invite.grantedBy === "patient" ? `${invite.patient.givenName} can see it and end your access at any time` : "our reception can end it at any time"}.
        </p>
        <div className="mt-6">
          {wrongAccount ? (
            <p className="text-sm font-medium text-red-700 dark:text-red-300">This invite was sent to another email address. Sign out and sign in with that address to accept it.</p>
          ) : (
            <AcceptButton token={token} />
          )}
        </div>
      </Panel>
    </div>
  );
}
