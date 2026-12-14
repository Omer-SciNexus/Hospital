import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { GrantedList, InviteForm } from "@/components/family/family-forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/config/demo";
import { FAMILY_LEVELS, MIN_AGE_TO_INVITE } from "@/config/family";
import { ageOn } from "@/lib/family/rules";
import { getDb } from "@/server/db";
import { listGranted, listHeld } from "@/server/family/family";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "Family access" };

/** Family access: who can see my record, and whose records I can see. */
export default async function Page() {
  if (DEMO_MODE) notFound();
  const { user } = await requireRole("patient", "/dashboard/family");
  const record = await getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true, birthDate: true } });
  const [held, granted] = await Promise.all([listHeld(user.id), record ? listGranted(record.id) : Promise.resolve([])]);
  const canInvite = !!record && ageOn(record.birthDate) >= MIN_AGE_TO_INVITE;

  return (
    <div>
      <PageHeader
        eyebrow="My health"
        title="Family access"
        description="Let a family member or carer see your record, or act for you. And see the records of the people you care for."
      />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <Panel title="People I care for">
          {held.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody has given you access to their record. When someone invites you, you get an email with a link.</p>
          ) : (
            <ul className="divide-y divide-border rounded-2xl border border-border" aria-label="People I care for">
              {held.map((h) => (
                <li key={h.id}>
                  <Link href={`/dashboard/family/${h.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{h.name}</span>
                      <span className="block text-sm text-muted-foreground">
                        {h.relation} · {FAMILY_LEVELS[h.level].label}
                        {h.endsOn ? ` · until ${h.endsOn}` : ""}
                      </span>
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Who can see my record">
          {!record ? (
            <div>
              <p className="text-sm text-muted-foreground">To give someone access, link your account to your hospital record first.</p>
              <Button asChild variant="soft" size="sm" className="mt-4">
                <Link href="/dashboard/link-record">Link my hospital record</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              <GrantedList rows={granted} as="patient" />
              {canInvite ? (
                <div className="border-t border-border pt-5">
                  <h3 className="mb-3 flex items-center gap-2 font-bold">
                    Invite someone <Badge variant="muted">up to 5 people</Badge>
                  </h3>
                  <InviteForm />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Family access for young people under {MIN_AGE_TO_INVITE} is set up by our reception.</p>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
