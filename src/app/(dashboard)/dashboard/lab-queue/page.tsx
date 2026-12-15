import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { RoleGate } from "@/components/dashboard/role-gate";
import { LabQueue } from "@/components/dashboard/pharmacy/lab-queue";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { DEMO_MODE } from "@/config/demo";
import { formatDay } from "@/lib/utils";
import { labQueue, type LabQueueRow } from "@/server/lab/lab";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "Lab queue" };

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["pharmacist"]}>
        <LabQueue />
      </RoleGate>
    );
  }

  const { user } = await requireRole("lab", "/dashboard/lab-queue");
  const { open, done } = await labQueue(user.id);
  return (
    <div>
      <PageHeader eyebrow="Lab" title="Lab queue" description="Tests that doctors and nurses ordered. Urgent ones first, then the oldest. Open an order to enter the values." />
      <div className="max-w-4xl space-y-6">
        <Panel title={`Waiting (${open.length})`}>
          {open.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting. Well done.</p> : <QueueList rows={open} label="Waiting lab orders" />}
        </Panel>
        <Panel title="Finished by me, last 7 days">
          {done.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : <QueueList rows={done} label="Finished lab orders" />}
        </Panel>
      </div>
    </div>
  );
}

function QueueList({ rows, label }: { rows: LabQueueRow[]; label: string }) {
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border" aria-label={label}>
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/dashboard/lab-queue/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 font-semibold">
                {r.patient.name}
                {r.urgent && r.status === "ordered" && <Badge variant="red">Urgent</Badge>}
                {r.status === "ordered" && r.entered > 0 && (
                  <Badge variant="coral">
                    {r.entered} of {r.needed} values
                  </Badge>
                )}
              </span>
              <span className="block text-sm text-muted-foreground">
                Born {formatDay(r.patient.birthDate)} · <span className="font-mono">{r.patient.mrn}</span>
              </span>
              <span className="block text-sm">{r.tests.join(", ")}</span>
              <span className="block text-xs text-muted-foreground">
                {r.resulted ? `Finished ${r.resulted}` : `Ordered ${r.ordered}`}
                {r.department ? ` · ${r.department}` : ""}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
