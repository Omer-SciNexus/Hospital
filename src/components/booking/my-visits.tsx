"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, LoaderCircle, MapPin, Phone } from "lucide-react";
import { MAX_UPCOMING_VISITS, PATIENT_CHANGE_HOURS } from "@/config/booking";
import { site } from "@/config/site";
import type { MyVisit } from "@/server/booking/lists";
import { cancelMyVisit } from "@/server/booking/visit-actions";
import { FormError } from "@/components/auth/account/shared";
import { PageHeader } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { VisitStatus } from "./staff-visit-list";

function VisitCard({ visit, onCancel }: { visit: MyVisit; onCancel: (v: MyVisit) => void }) {
  return (
    <li className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5 shadow-soft sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-muted-foreground">
          {visit.day}
          {visit.status !== "booked" && <VisitStatus status={visit.status} />}
          {visit.statusNote && <span className="text-xs">{visit.statusNote}</span>}
        </p>
        <p className="font-display text-xl font-bold">{visit.time}</p>
        <p className="font-semibold">
          {visit.doctorSlug ? (
            <Link href={`/doctors/${visit.doctorSlug}`} className="hover:underline">
              {visit.doctorName}
            </Link>
          ) : (
            visit.doctorName
          )}
          <span className="font-normal text-muted-foreground"> · {visit.department}</span>
        </p>
        {visit.place && visit.upcoming && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden /> {visit.place}
          </p>
        )}
        {visit.reason && <p className="text-sm text-muted-foreground">Your note: “{visit.reason}”</p>}
        <p className="text-xs text-muted-foreground">Reference {visit.ref}</p>
      </div>
      {visit.upcoming && visit.status === "booked" && (
        <div className="flex flex-wrap gap-2 sm:flex-col sm:items-end">
          {visit.canChange ? (
            <>
              {visit.doctorSlug && (
                <Button size="sm" variant="soft" asChild>
                  <Link href={`/doctors/${visit.doctorSlug}?move=${visit.id}#book`}>Change time</Link>
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => onCancel(visit)} aria-label={`Cancel visit on ${visit.day} at ${visit.time}`}>
                Cancel
              </Button>
            </>
          ) : (
            <p className="flex max-w-52 items-start gap-1.5 text-xs text-muted-foreground">
              <Phone className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Less than {PATIENT_CHANGE_HOURS} hours to go. To change it, call {site.phone}.
            </p>
          )}
        </div>
      )}
    </li>
  );
}

export function MyVisits({ visits, linked }: { visits: MyVisit[]; linked: boolean }) {
  const router = useRouter();
  const [cancelling, setCancelling] = useState<MyVisit | null>(null);
  const { pending, error, setError, run } = useAction();
  const upcoming = visits.filter((v) => v.upcoming);
  const past = visits.filter((v) => !v.upcoming);

  return (
    <div>
      <PageHeader
        eyebrow="Patient portal"
        title="My appointments"
        description={`Change or cancel online until ${PATIENT_CHANGE_HOURS} hours before a visit. Times are hospital time.`}
        actions={
          <Button asChild>
            <Link href="/doctors">
              <CalendarPlus aria-hidden /> Book a visit
            </Link>
          </Button>
        }
      />
      {!linked && (
        <p className="mb-6 max-w-3xl rounded-2xl bg-blue-50 p-4 text-sm text-blue-800 dark:bg-blue-950 dark:text-blue-200">
          First visit? Please bring an ID card. Reception will find or create your hospital record and can give you a code to link it to this account.
        </p>
      )}

      <section aria-labelledby="upcoming-title" className="max-w-3xl">
        <h2 id="upcoming-title" className="mb-3 flex items-center gap-2 text-lg font-bold">
          Upcoming <Badge variant="muted">{upcoming.length} of {MAX_UPCOMING_VISITS}</Badge>
        </h2>
        {upcoming.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No upcoming visits.</p>
        ) : (
          <ul className="space-y-3" aria-label="Upcoming visits">
            {upcoming.map((v) => (
              <VisitCard
                key={v.id}
                visit={v}
                onCancel={(visit) => {
                  setError("");
                  setCancelling(visit);
                }}
              />
            ))}
          </ul>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="past-title" className="mt-10 max-w-3xl">
          <h2 id="past-title" className="mb-3 text-lg font-bold">
            Past and cancelled
          </h2>
          <ul className="space-y-3" aria-label="Past and cancelled visits">
            {past.map((v) => (
              <VisitCard key={v.id} visit={v} onCancel={() => {}} />
            ))}
          </ul>
        </section>
      )}

      <Dialog open={!!cancelling} onOpenChange={(open) => !open && setCancelling(null)}>
        <DialogContent size="sm">
          <DialogTitle>Cancel this visit?</DialogTitle>
          <DialogDescription>
            {cancelling?.day} at {cancelling?.time} with {cancelling?.doctorName}. Someone else can then book this time.
          </DialogDescription>
          <div className="mt-3">
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCancelling(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() =>
                cancelling &&
                run(() => cancelMyVisit(cancelling.id), "Visit cancelled", () => {
                  setCancelling(null);
                  router.refresh();
                })
              }
            >
              {pending && <LoaderCircle className="animate-spin" aria-hidden />}
              Cancel visit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
