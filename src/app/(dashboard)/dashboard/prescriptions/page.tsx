import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pill } from "lucide-react";
import { RoleGate } from "@/components/dashboard/role-gate";
import { PrescriptionsScreen } from "@/components/dashboard/patient/prescriptions-screen";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { DoctorActions, RepeatButton } from "@/components/prescriptions/prescription-forms";
import { PrescriptionView } from "@/components/prescriptions/prescription-view";
import { Button } from "@/components/ui/button";
import { clinicalRoleOf } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { hasRole } from "@/config/roles";
import { getDb } from "@/server/db";
import { listPrescriptionsForPatient, repeatRequestsFor } from "@/server/prescriptions/prescriptions";
import { requireSession } from "@/server/session";

export const metadata: Metadata = { title: DEMO_MODE ? "Prescriptions" : "Medicines" };

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["patient"]}>
        <PrescriptionsScreen />
      </RoleGate>
    );
  }

  const { user } = await requireSession("/dashboard/prescriptions");
  const roles = user.roles ?? [];
  const role = clinicalRoleOf(roles);
  // Someone who is staff and patient uses this page as staff (as with messages and lab results).
  if (role) return <StaffPage viewer={{ id: user.id, roles, departments: user.departments ?? [] }} isDoctor={role === "doctor"} />;
  if (!hasRole(roles, "patient")) notFound();
  return <PatientPage userId={user.id} />;
}

async function StaffPage({ viewer, isDoctor }: { viewer: { id: string; roles: string[]; departments: string[] }; isDoctor: boolean }) {
  const requests = await repeatRequestsFor(viewer);
  return (
    <div>
      <PageHeader
        eyebrow="Clinical"
        title="Prescriptions"
        description={`Repeat requests from patients you care for. ${isDoctor ? "Approve them (they go to the pharmacy) or decline them with a reason." : "A doctor approves or declines them."} To prescribe, open the patient's record.`}
      />
      <div className="max-w-4xl">
        <Panel title={`Repeat requests (${requests.length})`}>
          {requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">No repeat requests waiting.</p>
          ) : (
            <div className="space-y-5">
              {requests.map((r) => (
                <section key={r.fillId} aria-label={`Repeat request for ${r.patient.name}`} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">
                      {r.patient.name} <span className="font-mono text-sm font-normal text-muted-foreground">{r.patient.mrn}</span>
                    </p>
                    <Button asChild size="sm" variant="ghost">
                      <Link href={`/dashboard/patients/${r.patient.id}`}>Open record</Link>
                    </Button>
                  </div>
                  <PrescriptionView rx={r.prescription} footer={isDoctor ? <DoctorActions rx={r.prescription} /> : null} />
                </section>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

async function PatientPage({ userId }: { userId: string }) {
  const record = await getDb().patient.findUnique({ where: { userId }, select: { id: true } });
  const prescriptions = record ? await listPrescriptionsForPatient(record.id) : [];
  return (
    <div>
      <PageHeader
        eyebrow="My health"
        title="My medicines"
        description="Medicines your doctors prescribed. Collect them at our hospital pharmacy. When a doctor allowed repeats, you can ask for one here; a doctor checks each request."
      />
      <div className="max-w-3xl space-y-4">
        {!record ? (
          <Panel title="Link your hospital record first">
            <Pill className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Prescriptions belong to your hospital record. Ask our reception for a code at your next visit, then link your record.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/link-record">Link my hospital record</Link>
            </Button>
          </Panel>
        ) : prescriptions.length === 0 ? (
          <Panel title="No medicines yet">
            <p className="text-sm text-muted-foreground">When a doctor prescribes a medicine for you, it appears here.</p>
          </Panel>
        ) : (
          prescriptions.map((rx) => <PrescriptionView key={rx.id} rx={rx} forPatient footer={<RepeatButton rx={rx} />} />)
        )}
      </div>
    </div>
  );
}
