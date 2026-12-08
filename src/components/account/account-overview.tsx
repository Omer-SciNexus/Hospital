import Link from "next/link";
import { CalendarDays, CircleCheck, IdCard, Link2, ShieldCheck } from "lucide-react";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";

/** Real-mode home. Grows as booking and records get real backends. */
export function AccountOverview({
  name,
  welcome,
  mrn,
  nextVisit,
}: {
  name: string;
  welcome: boolean;
  mrn: string | null;
  nextVisit: { day: string; time: string; doctorName: string } | null;
}) {
  const first = name.trim().split(/\s+/)[0];
  return (
    <div>
      <PageHeader eyebrow="Patient portal" title={`Hello, ${first}`} description="Your account is ready. Book visits, link your hospital record and manage your data here." />

      {welcome && (
        <p role="status" className="mb-6 flex items-center gap-2 rounded-2xl bg-green-50 px-4 py-3 text-sm font-medium text-green-800 dark:bg-green-950 dark:text-green-200">
          <CircleCheck className="size-4 shrink-0" aria-hidden /> Your email is confirmed. Welcome!
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {mrn ? (
          <Panel title="My hospital record">
            <Link2 className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              Your account is linked to hospital number <span className="font-mono font-semibold text-foreground">{mrn}</span>.
            </p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/link-record">View details</Link>
            </Button>
          </Panel>
        ) : (
          <Panel title="Already a patient here?">
            <IdCard className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">
              Link your hospital record to this account. Reception checks your ID and gives you a one-time code.
            </p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/link-record">I have a code</Link>
            </Button>
          </Panel>
        )}
        <Panel title={nextVisit ? "Your next visit" : "Book a visit"}>
          <CalendarDays className="size-8 text-primary" aria-hidden />
          {nextVisit ? (
            <p className="mt-3 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">
                {nextVisit.day} at {nextVisit.time}
              </span>{" "}
              with {nextVisit.doctorName}.
            </p>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Find a doctor and book a free time online.</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="soft" size="sm">
              <Link href={nextVisit ? "/dashboard/appointments" : "/doctors"}>{nextVisit ? "My appointments" : "Find a doctor"}</Link>
            </Button>
          </div>
        </Panel>
        <Panel title="Keep your account safe">
          <ShieldCheck className="size-8 text-primary" aria-hidden />
          <p className="mt-3 text-sm text-muted-foreground">Use a password you don&apos;t use anywhere else, and sign out on shared computers.</p>
          <Button asChild variant="soft" size="sm" className="mt-4">
            <Link href="/dashboard/settings">Account & security</Link>
          </Button>
        </Panel>
      </div>
    </div>
  );
}
