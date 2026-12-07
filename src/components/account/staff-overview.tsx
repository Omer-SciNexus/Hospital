import Link from "next/link";
import { ClipboardList, FileSearch, IdCard, ShieldCheck, Users } from "lucide-react";
import { STAFF_IDLE_MINUTES, STAFF_SESSION_HOURS } from "@/config/roles";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";

/** Real-mode home for staff. Their work screens appear here as each part gets a real backend. */
export function StaffOverview({
  name,
  isAdmin,
  isReception,
  isClinical,
  reviewsWaiting,
}: {
  name: string;
  isAdmin: boolean;
  isReception: boolean;
  isClinical: boolean;
  reviewsWaiting: number;
}) {
  const first = name.trim().split(/\s+/)[0];
  return (
    <div>
      <PageHeader eyebrow="Staff" title={`Hello, ${first}`} description="Your work screens open here step by step, as each part of the system goes live." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {isClinical && (
          <Panel title="Patients">
            <Users className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Your care team, your departments&apos; patients, and search.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/patients">Open patients</Link>
            </Button>
          </Panel>
        )}
        {isReception && (
          <Panel title="Reception">
            <ClipboardList className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Find or register patients, check their ID and give them a code to link their online account.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/reception">Open reception</Link>
            </Button>
          </Panel>
        )}
        {isAdmin && (
          <Panel title="Staff accounts">
            <IdCard className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Invite staff, change their access, and reset two-step login for a lost phone.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/staff">Open staff accounts</Link>
            </Button>
          </Panel>
        )}
        {isAdmin && (
          <Panel title="Access review">
            <FileSearch className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              {reviewsWaiting === 0
                ? "No emergency access is waiting for review."
                : `${reviewsWaiting} emergency ${reviewsWaiting === 1 ? "access is" : "accesses are"} waiting for review.`}
            </p>
            <Button asChild variant={reviewsWaiting ? "primary" : "soft"} size="sm" className="mt-4">
              <Link href="/dashboard/access-review">Open access review</Link>
            </Button>
          </Panel>
        )}
        <Panel title="Shared computers">
          <ShieldCheck className="size-8 text-primary" aria-hidden />
          <p className="mt-3 text-sm text-muted-foreground">
            You are signed out after {STAFF_IDLE_MINUTES} minutes without activity, and after {STAFF_SESSION_HOURS} hours at most. Always sign out when you leave.
          </p>
        </Panel>
      </div>
    </div>
  );
}
