import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { RoleGate } from "@/components/dashboard/role-gate";
import { ResultsScreen } from "@/components/dashboard/clinical/doctor/results-screen";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { LabOrderView } from "@/components/lab/lab-order-view";
import { ReleaseForm } from "@/components/lab/staff-lab";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { clinicalRoleOf } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { LAB_AUTO_RELEASE_DAYS } from "@/config/lab";
import { hasRole } from "@/config/roles";
import { getDb } from "@/server/db";
import { labWorkFor, listLabOrdersForPatient } from "@/server/lab/lab";
import { requireSession } from "@/server/session";

export const metadata: Metadata = { title: "Lab results" };

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["doctor"]}>
        <Suspense>
          <ResultsScreen />
        </Suspense>
      </RoleGate>
    );
  }

  const { user } = await requireSession("/dashboard/results");
  const roles = user.roles ?? [];
  const role = clinicalRoleOf(roles);
  // Someone who is staff and patient uses this page as staff (as with messages).
  if (role) return <StaffResults viewer={{ id: user.id, roles, departments: user.departments ?? [] }} canRelease={role === "doctor"} />;
  if (!hasRole(roles, "patient")) notFound();
  return <PatientResults userId={user.id} />;
}

async function StaffResults({ viewer, canRelease }: { viewer: { id: string; roles: string[]; departments: string[] }; canRelease: boolean }) {
  const { toRelease, waiting } = await labWorkFor(viewer);
  return (
    <div>
      <PageHeader
        eyebrow="Clinical"
        title="Lab results"
        description={`Results from the lab for your patients and the tests you ordered. ${canRelease ? "Check them and release them to the patient" : "A doctor releases them to the patient"}; after ${LAB_AUTO_RELEASE_DAYS} days they are shown anyway.`}
      />
      <div className="max-w-4xl space-y-6">
        <Panel title={`Ready to release (${toRelease.length})`}>
          {toRelease.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting for review.</p>
          ) : (
            <div className="space-y-4">
              {toRelease.map((o) => (
                <section key={o.id} aria-label={`Result for ${o.patient.name}`} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">
                      {o.patient.name} <span className="font-mono text-sm font-normal text-muted-foreground">{o.patient.mrn}</span>
                    </p>
                    <div className="flex items-center gap-2">
                      {o.abnormal > 0 && <Badge variant="red">{o.abnormal} outside the normal range</Badge>}
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/dashboard/patients/${o.patient.id}`}>Open record</Link>
                      </Button>
                    </div>
                  </div>
                  <LabOrderView order={o} footer={canRelease ? <ReleaseForm orderId={o.id} /> : null} />
                </section>
              ))}
            </div>
          )}
        </Panel>
        <Panel title={`Waiting for the lab, ordered by me (${waiting.length})`}>
          {waiting.length === 0 ? (
            <p className="text-sm text-muted-foreground">No open orders.</p>
          ) : (
            <ul className="divide-y divide-border rounded-2xl border border-border text-sm" aria-label="Waiting for the lab">
              {waiting.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <span>
                    <Link href={`/dashboard/patients/${o.patient.id}`} className="font-semibold hover:underline">
                      {o.patient.name}
                    </Link>
                    <span className="block text-muted-foreground">
                      {o.tests.join(", ")} · ordered {o.ordered}
                    </span>
                  </span>
                  {o.urgent && <Badge variant="red">Urgent</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

async function PatientResults({ userId }: { userId: string }) {
  const record = await getDb().patient.findUnique({ where: { userId }, select: { id: true } });
  const orders = record ? await listLabOrdersForPatient(record.id) : [];
  return (
    <div>
      <PageHeader
        eyebrow="My health"
        title="My lab results"
        description={`Your blood tests and other lab tests. Your doctor checks each result first and may add a comment; after ${LAB_AUTO_RELEASE_DAYS} days you see it anyway. Values outside the normal range are marked, which is not always a problem: ask your care team.`}
      />
      <div className="max-w-3xl space-y-4">
        {!record ? (
          <Panel title="Link your hospital record first">
            <FlaskConical className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Lab results belong to your hospital record. Ask our reception for a code at your next visit, then link your record.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/link-record">Link my hospital record</Link>
            </Button>
          </Panel>
        ) : orders.length === 0 ? (
          <Panel title="No lab results yet">
            <p className="text-sm text-muted-foreground">When your doctor or nurse orders a test, you see it here. We send you an email when a result is ready.</p>
          </Panel>
        ) : (
          orders.map((o) => <LabOrderView key={o.id} order={o} forPatient />)
        )}
      </div>
    </div>
  );
}
