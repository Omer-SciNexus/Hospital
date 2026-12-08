"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleSlash, LoaderCircle, Phone, X } from "lucide-react";
import { appointmentStatusLabels, type AppointmentStatus } from "@/config/booking";
import type { StaffVisit } from "@/server/booking/lists";
import { cancelVisitAsStaff, checkInVisit, markNoShow } from "@/server/booking/visit-actions";
import { FormError } from "@/components/auth/account/shared";
import { useAction } from "@/components/patients/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Label, Textarea } from "@/components/ui/form-controls";

const statusBadge: Record<AppointmentStatus, "brand" | "green" | "red" | "muted"> = {
  booked: "brand",
  checked_in: "green",
  no_show: "red",
  cancelled: "muted",
};

export function VisitStatus({ status }: { status: AppointmentStatus }) {
  return <Badge variant={statusBadge[status]}>{appointmentStatusLabels[status]}</Badge>;
}

/**
 * Visits grouped by day. `as` decides the buttons: reception checks patients in and can
 * open the record; the doctor sees the reason and can cancel their own visits.
 */
export function StaffVisitList({ visits, as, today, emptyText }: { visits: StaffVisit[]; as: "doctor" | "reception"; today: string; emptyText: string }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  const [cancelling, setCancelling] = useState<StaffVisit | null>(null);
  const [reason, setReason] = useState("");
  const cancel = useAction();

  if (visits.length === 0) return <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{emptyText}</p>;

  const days = [...new Set(visits.map((v) => v.day))];
  return (
    <div className="space-y-6">
      <FormError message={error} />
      {days.map((day) => {
        const list = visits.filter((v) => v.day === day);
        return (
          <section key={day} aria-label={list[0].dayLabel}>
            <h2 className="mb-2 text-sm font-bold">
              {list[0].dayLabel}
              {day === today && <span className="ml-2 text-primary">Today</span>}
            </h2>
            <ul className="divide-y divide-border rounded-2xl border border-border bg-surface shadow-soft" aria-label={`Visits ${list[0].dayLabel}`}>
              {list.map((v) => (
                <li key={v.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="w-24 shrink-0">
                    <p className="font-display text-lg font-bold">{v.time}</p>
                    <p className="text-xs text-muted-foreground">until {v.endTime}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {v.patient?.name || "Deleted account"}
                      <VisitStatus status={v.status} />
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {as === "reception" ? `${v.doctorName} · ` : ""}
                      {v.department} · Ref {v.ref}
                      {v.patient?.mrn ? ` · ${v.patient.mrn}` : v.patient ? " · No hospital record linked yet" : ""}
                    </p>
                    {v.reason && <p className="mt-1 text-sm">“{v.reason}”</p>}
                    {as === "reception" && v.patient?.phone && (
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Phone className="size-3.5" aria-hidden /> {v.patient.phone}
                      </p>
                    )}
                  </div>
                  {v.status === "booked" && (
                    <div className="flex flex-wrap gap-2">
                      {as === "reception" && day === today && (
                        <Button
                          size="sm"
                          variant="soft"
                          disabled={pending}
                          aria-label={`Check in ${v.time} ${v.patient?.name ?? ""}`}
                          onClick={() => run(() => checkInVisit(v.id), "Checked in", () => router.refresh())}
                        >
                          <CircleCheck aria-hidden /> Check in
                        </Button>
                      )}
                      {v.started && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={pending}
                          aria-label={`Did not come ${v.time} ${v.patient?.name ?? ""}`}
                          onClick={() => run(() => markNoShow(v.id), "Marked as did not come", () => router.refresh())}
                        >
                          <CircleSlash aria-hidden /> Did not come
                        </Button>
                      )}
                      {!v.started && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={pending}
                          aria-label={`Cancel visit ${v.time} ${v.patient?.name ?? ""}`}
                          onClick={() => {
                            setReason("");
                            cancel.setError("");
                            setCancelling(v);
                          }}
                        >
                          <X aria-hidden /> Cancel
                        </Button>
                      )}
                    </div>
                  )}
                  {as === "reception" && v.patient?.patientId && (
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/dashboard/reception/${v.patient.patientId}`}>Record</Link>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <Dialog open={!!cancelling} onOpenChange={(open) => !open && setCancelling(null)}>
        <DialogContent size="sm">
          <DialogTitle>Cancel this visit?</DialogTitle>
          <DialogDescription>
            {cancelling?.dayLabel} at {cancelling?.time}, {cancelling?.patient?.name}. The patient gets an email with your reason.
          </DialogDescription>
          <form
            noValidate
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cancelling) return;
              cancel.run(() => cancelVisitAsStaff({ id: cancelling.id, reason }), "Visit cancelled", () => {
                setCancelling(null);
                router.refresh();
              });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="cancel-reason">Reason (the patient sees it)</Label>
              <Textarea id="cancel-reason" rows={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: the doctor is ill. Please book a new time." />
            </div>
            <FormError message={cancel.error} />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCancelling(null)}>
                Keep the visit
              </Button>
              <Button type="submit" variant="danger" disabled={cancel.pending}>
                {cancel.pending && <LoaderCircle className="animate-spin" aria-hidden />}
                Cancel visit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
