import { Pill, ShieldAlert } from "lucide-react";
import type { FillStatus } from "@/config/medicines";
import type { ShownPrescription } from "@/server/prescriptions/prescriptions";
import { Badge } from "@/components/ui/badge";

const FILL_VARIANT: Record<FillStatus, "blue" | "coral" | "green" | "muted" | "red"> = {
  requested: "coral",
  to_dispense: "blue",
  dispensed: "green",
  declined: "red",
  not_dispensed: "red",
  cancelled: "muted",
};

/** Patients read "ready to collect" where staff read "ready for the pharmacy". */
const PATIENT_FILL: Partial<Record<FillStatus, string>> = {
  to_dispense: "Ready to collect at the hospital pharmacy",
};

/**
 * One prescription: the medicine, how to take it, who prescribed it, repeats left and every
 * hand-out with its outcome. The same view for patients, family members and staff.
 */
export function PrescriptionView({ rx, forPatient = false, footer }: { rx: ShownPrescription; forPatient?: boolean; footer?: React.ReactNode }) {
  return (
    <article aria-label={`Medicine: ${rx.medicine}`} className="rounded-2xl border border-border p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-bold">
            <Pill className="size-4 shrink-0 text-primary" aria-hidden />
            {rx.medicine} <span className="font-normal text-muted-foreground">{rx.form}</span>
          </h3>
          <p className="mt-1 text-sm">{rx.dose}</p>
          {rx.reason && <p className="text-sm text-muted-foreground">For: {rx.reason}</p>}
        </div>
        <Badge variant={rx.status === "active" ? "green" : "muted"}>{rx.statusLabel}</Badge>
      </header>

      {!forPatient && (rx.allergyWarning.length > 0 || rx.allergyOverride) && (
        <div className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100">
          {rx.allergyWarning.length > 0 && (
            <p className="flex items-start gap-2 font-semibold">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              Allergy on the record: {rx.allergyWarning.join("; ")}
            </p>
          )}
          {rx.allergyOverride && <p className="mt-1">Prescribed anyway because: {rx.allergyOverride}</p>}
        </div>
      )}

      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Amount each time</dt>
        <dd>{rx.amount}</dd>
        <dt className="text-muted-foreground">Repeats</dt>
        <dd>{rx.repeatsAllowed === 0 ? "None" : `${rx.repeatsLeft} of ${rx.repeatsAllowed} left`}</dd>
        <dt className="text-muted-foreground">Prescribed</dt>
        <dd>
          {rx.prescribed} by {rx.prescribedBy}
          {rx.department ? ` · ${rx.department}` : ""}
        </dd>
        {!forPatient && rx.pharmacyNote && (
          <>
            <dt className="text-muted-foreground">Note for the pharmacy</dt>
            <dd>{rx.pharmacyNote}</dd>
          </>
        )}
      </dl>

      {rx.status === "stopped" && (
        <p className="mt-3 text-sm text-muted-foreground">
          Stopped {rx.stopped}
          {rx.stopReason ? `: ${rx.stopReason}` : "."}
        </p>
      )}

      {rx.fills.length > 0 && (
        <section aria-label="Hand-outs" className="mt-4 border-t border-border pt-3">
          <h4 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">Hand-outs</h4>
          <ul className="mt-2 space-y-2 text-sm">
            {rx.fills.map((f) => (
              <li key={f.id} className="flex flex-wrap items-start justify-between gap-2">
                <span>
                  {f.kind === "first" ? "First hand-out" : `Repeat, asked for ${f.when}`}
                  {f.requestedBy && !forPatient ? ` by ${f.requestedBy}` : ""}
                  {f.declineReason && <span className="block text-muted-foreground">Reason: {f.declineReason}</span>}
                  {f.pharmacyReason && <span className="block text-muted-foreground">Pharmacy: {f.pharmacyReason}</span>}
                  {!forPatient && f.allergyOverride && <span className="block text-red-800 dark:text-red-200">Approved despite an allergy: {f.allergyOverride}</span>}
                  {f.handled && f.status === "dispensed" && <span className="block text-muted-foreground">Handed out {f.handled}</span>}
                </span>
                <Badge variant={FILL_VARIANT[f.status]}>{(forPatient && PATIENT_FILL[f.status]) || f.statusLabel}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
      {footer}
    </article>
  );
}
