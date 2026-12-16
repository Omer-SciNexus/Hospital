import { AlertTriangle, ShieldAlert } from "lucide-react";
import { SEVERITY_SHORT, type AllergySeverity, type AllergyStatus } from "@/config/allergies";
import type { AllergyOverview, ShownAlert, ShownAllergy } from "@/server/allergies/allergies";
import { Badge } from "@/components/ui/badge";

const SEVERITY_VARIANT: Record<AllergySeverity, "red" | "coral" | "blue" | "muted"> = { severe: "red", moderate: "coral", mild: "blue", unknown: "muted" };
const STATUS_VARIANT: Record<AllergyStatus, "coral" | "green" | "muted"> = { reported: "coral", confirmed: "green", not_confirmed: "muted", removed: "muted" };

export const isActiveAllergy = (a: ShownAllergy) => a.status === "reported" || a.status === "confirmed";

/** One line about the allergy list as a whole: checked or not, and when. */
export function CheckedLine({ overview }: { overview: AllergyOverview }) {
  const active = overview.allergies.filter(isActiveAllergy).length;
  if (!overview.lastCheck) {
    return <p className="text-sm text-muted-foreground">{active === 0 ? "No allergies recorded. The list was not checked with the patient yet." : "Not checked with the patient yet."}</p>;
  }
  return (
    <p className="text-sm text-muted-foreground">
      {active === 0 && <strong className="font-semibold text-foreground">No known allergies. </strong>}
      Checked with the patient {overview.lastCheck.when} by {overview.lastCheck.by}.
    </p>
  );
}

/** One allergy with its reaction, severity and history. */
export function AllergyItem({ allergy, children }: { allergy: ShownAllergy; children?: React.ReactNode }) {
  const active = isActiveAllergy(allergy);
  return (
    <li aria-label={`Allergy: ${allergy.label}`} className="rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className={active ? "flex items-center gap-2 font-semibold" : "flex items-center gap-2 font-semibold text-muted-foreground line-through"}>
          {active && <ShieldAlert className="size-4 shrink-0 text-red-600" aria-hidden />}
          {allergy.label}
        </p>
        <span className="flex flex-wrap gap-1">
          {active && <Badge variant={SEVERITY_VARIANT[allergy.severity]}>{SEVERITY_SHORT[allergy.severity]}</Badge>}
          {allergy.status !== "confirmed" && <Badge variant={STATUS_VARIANT[allergy.status]}>{allergy.statusLabel}</Badge>}
        </span>
      </div>
      {allergy.reaction && <p className="mt-1 text-sm">Reaction: {allergy.reaction}</p>}
      <p className="mt-1 text-xs text-muted-foreground">
        Added {allergy.added} by {allergy.addedBy}
        {allergy.confirmed ? ` · confirmed ${allergy.confirmed} by ${allergy.confirmedBy}` : ""}
      </p>
      {allergy.closed && (
        <p className="mt-1 text-xs text-muted-foreground">
          {allergy.status === "removed" ? "Removed" : "Not added"} {allergy.closed} by {allergy.closedBy}: {allergy.closeReason}
        </p>
      )}
      {children}
    </li>
  );
}

/** One alert, for example "Fall risk", with its note. */
export function AlertItem({ alert, children }: { alert: ShownAlert; children?: React.ReactNode }) {
  return (
    <li aria-label={`Alert: ${alert.label}`} className={alert.ended ? "rounded-xl border border-border p-3" : "rounded-xl border border-coral-100 bg-coral-50 p-3 dark:border-orange-900 dark:bg-orange-950"}>
      <p className={alert.ended ? "font-semibold text-muted-foreground line-through" : "flex items-center gap-2 font-semibold"}>
        {!alert.ended && <AlertTriangle className="size-4 shrink-0 text-coral-700" aria-hidden />}
        <span>
          {alert.label}
          {alert.note && <span className="font-normal"> · {alert.note}</span>}
        </span>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Added {alert.added} by {alert.addedBy}
        {alert.ended ? ` · ended ${alert.ended} by ${alert.endedBy}${alert.endReason ? `: ${alert.endReason}` : ""}` : ""}
      </p>
      {children}
    </li>
  );
}

/** Read-only list for patients and family members (and the parts staff do not change). */
export function AllergyLists({ overview, earlierTitle = "Earlier entries" }: { overview: AllergyOverview; earlierTitle?: string }) {
  const activeAlerts = overview.alerts.filter((a) => !a.ended);
  const active = overview.allergies.filter(isActiveAllergy);
  const earlier = overview.allergies.filter((a) => !isActiveAllergy(a));
  return (
    <div className="space-y-4">
      {activeAlerts.length > 0 && (
        <ul className="space-y-2" aria-label="Alerts">
          {activeAlerts.map((a) => (
            <AlertItem key={a.id} alert={a} />
          ))}
        </ul>
      )}
      {active.length > 0 && (
        <ul className="space-y-2" aria-label="Allergies">
          {active.map((a) => (
            <AllergyItem key={a.id} allergy={a} />
          ))}
        </ul>
      )}
      <CheckedLine overview={overview} />
      {earlier.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">
            {earlierTitle} ({earlier.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {earlier.map((a) => (
              <AllergyItem key={a.id} allergy={a} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
