import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { RoleGate } from "@/components/dashboard/role-gate";
import { RxQueue } from "@/components/dashboard/pharmacy/rx-queue";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { DEMO_MODE } from "@/config/demo";
import { formatDay } from "@/lib/utils";
import { pharmacyQueue, type PharmacyRow } from "@/server/prescriptions/prescriptions";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: DEMO_MODE ? "Rx to verify" : "Pharmacy queue" };

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["pharmacist"]}>
        <RxQueue />
      </RoleGate>
    );
  }

  const { user } = await requireRole("pharmacist", "/dashboard/rx-queue");
  const { open, done } = await pharmacyQueue(user.id);
  return (
    <div>
      <PageHeader eyebrow="Pharmacy" title="Pharmacy queue" description="Prescriptions and approved repeats to hand out, oldest first. Check the patient's ID, then mark each one handed out." />
      <div className="max-w-4xl space-y-6">
        <Panel title={`To hand out (${open.length})`}>
          {open.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting.</p> : <QueueList rows={open} label="To hand out" />}
        </Panel>
        <Panel title="Handled by me, last 7 days">
          {done.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : <QueueList rows={done} label="Handled by me" />}
        </Panel>
      </div>
    </div>
  );
}

function QueueList({ rows, label }: { rows: PharmacyRow[]; label: string }) {
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border" aria-label={label}>
      {rows.map((r) => (
        <li key={r.fillId}>
          <Link href={`/dashboard/rx-queue/${r.fillId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 font-semibold">
                {r.patient.name}
                {r.kind === "repeat" && <Badge variant="blue">Repeat</Badge>}
                {r.status === "not_dispensed" && <Badge variant="red">Not handed out</Badge>}
              </span>
              <span className="block text-sm text-muted-foreground">
                Born {formatDay(r.patient.birthDate)} · <span className="font-mono">{r.patient.mrn}</span>
              </span>
              <span className="block text-sm">
                {r.medicine} · {r.amount}
              </span>
              <span className="block text-xs text-muted-foreground">{r.handled ? `Handled ${r.handled}` : `Waiting since ${r.since}`}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
