import { ArrowDown, ArrowUp, FlaskConical, MessageSquareText } from "lucide-react";
import { LAB_FLAG_LABELS, type LabStatus } from "@/config/lab";
import type { ShownLabOrder } from "@/server/lab/lab";
import { Badge } from "@/components/ui/badge";

const STATUS_VARIANT: Record<LabStatus, "blue" | "coral" | "green" | "muted"> = {
  ordered: "blue",
  resulted: "coral",
  released: "green",
  cancelled: "muted",
};

/** The status as the patient reads it: values are only shown once released. */
const PATIENT_STATUS: Record<LabStatus, string> = {
  ordered: "Waiting for the lab",
  resulted: "Being checked by your doctor",
  released: "Result",
  cancelled: "Cancelled",
};

/**
 * One lab order: the tests, who ordered them, the values (with high and low marked) and the
 * doctor's comment. The same view for patients, family members and staff.
 */
export function LabOrderView({ order, forPatient = false, footer }: { order: ShownLabOrder; forPatient?: boolean; footer?: React.ReactNode }) {
  const title = order.tests.join(", ");
  return (
    <article aria-label={`Lab test: ${title}`} className="rounded-2xl border border-border p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-bold">
            <FlaskConical className="size-4 shrink-0 text-primary" aria-hidden />
            {title}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Ordered {order.ordered} by {order.orderedBy}
            {order.department ? ` · ${order.department}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {order.urgent && order.status === "ordered" && <Badge variant="red">Urgent</Badge>}
          <Badge variant={STATUS_VARIANT[order.status]}>{forPatient ? PATIENT_STATUS[order.status] : order.statusLabel}</Badge>
        </div>
      </header>

      {!forPatient && order.note && (
        <p className="mt-3 text-sm">
          <span className="font-semibold">Note for the lab:</span> {order.note}
        </p>
      )}

      {order.results.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <caption className="sr-only">Values of {title}</caption>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground uppercase">
                <th scope="col" className="py-2 pr-3 font-bold">Test</th>
                <th scope="col" className="py-2 pr-3 font-bold">Value</th>
                <th scope="col" className="py-2 pr-3 font-bold">Normal range</th>
                <th scope="col" className="py-2 font-bold">
                  <span className="sr-only">Mark</span>
                </th>
              </tr>
            </thead>
            {order.results.map((group) => (
              <tbody key={group.test}>
                {order.results.length > 1 && (
                  <tr>
                    <th scope="rowgroup" colSpan={4} className="pt-3 pb-1 text-left text-xs font-bold text-muted-foreground">
                      {group.test}
                    </th>
                  </tr>
                )}
                {group.rows.map((r) => (
                  <tr key={r.code} className="border-b border-border/60 last:border-0">
                    <th scope="row" className="py-2 pr-3 text-left font-medium">
                      {r.name}
                    </th>
                    <td className={`py-2 pr-3 font-semibold tabular-nums ${r.flag === "normal" ? "" : "text-red-700 dark:text-red-300"}`}>
                      {r.value} <span className="font-normal text-muted-foreground">{r.unit}</span>
                    </td>
                    <td className="py-2 pr-3 text-muted-foreground tabular-nums">{r.range ? `${r.range} ${r.unit}` : "—"}</td>
                    <td className="py-2">
                      {r.flag !== "normal" && (
                        <Badge variant="red" className="gap-1">
                          {r.flag === "high" ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}
                          {LAB_FLAG_LABELS[r.flag]}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}

      {order.status === "released" && (
        <div className="mt-4 space-y-2 text-sm">
          {order.comment && (
            <div className="rounded-xl bg-brand-50 px-4 py-3 dark:bg-brand-950">
              <p className="flex items-center gap-2 font-semibold">
                <MessageSquareText className="size-4" aria-hidden /> {order.releasedBy ? `Comment from ${order.releasedBy}` : "Comment"}
              </p>
              <p className="mt-1 whitespace-pre-line">{order.comment}</p>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {order.autoReleased
              ? `Shown on ${order.released} after the waiting time. No doctor has added a comment yet; ask your care team if you have questions.`
              : `Released ${order.released}${order.releasedBy ? ` by ${order.releasedBy}` : ""}.`}
          </p>
        </div>
      )}
      {order.status === "resulted" && forPatient && (
        <p className="mt-3 text-sm text-muted-foreground">The lab has finished. Your doctor checks the result first; you see it here within a few days.</p>
      )}
      {order.status === "resulted" && !forPatient && <p className="mt-3 text-xs text-muted-foreground">Lab finished {order.resulted}. Not yet shown to the patient.</p>}
      {order.status === "cancelled" && (
        <p className="mt-3 text-sm text-muted-foreground">
          Cancelled {order.cancelled}
          {order.cancelReason ? `: ${order.cancelReason}` : "."}
        </p>
      )}
      {footer}
    </article>
  );
}
