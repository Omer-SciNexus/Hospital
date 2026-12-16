import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Activity } from "lucide-react";
import { RoleGate } from "@/components/dashboard/role-gate";
import { VitalsScreen } from "@/components/dashboard/clinical/nurse/vitals-screen";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { PatientVitalsPanel } from "@/components/vitals/vitals-forms";
import { clinicalRoleOf } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { hasRole } from "@/config/roles";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { listVitalsForPatient } from "@/server/vitals/vitals";

export const metadata: Metadata = { title: "Vital signs" };

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["nurse"]}>
        <Suspense>
          <VitalsScreen />
        </Suspense>
      </RoleGate>
    );
  }

  const { user } = await requireSession("/dashboard/vitals");
  // Doctors and nurses record vital signs on the patient record; scores to review are on the patients page.
  if (clinicalRoleOf(user.roles ?? [])) redirect("/dashboard/patients");
  if (!hasRole(user.roles, "patient")) notFound();

  const record = await getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true } });
  const sets = record ? await listVitalsForPatient(record.id) : [];
  return (
    <div>
      <PageHeader
        eyebrow="My health"
        title="My vital signs"
        description="Blood pressure, pulse, temperature and other measurements our doctors and nurses took. If a value worries you, ask your care team."
      />
      <div className="max-w-4xl">
        {record ? (
          <PatientVitalsPanel sets={sets} empty="No vital signs yet. When a doctor or nurse measures them, you see them here." />
        ) : (
          <Panel title="Link your hospital record first">
            <Activity className="size-8 text-primary" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">Vital signs belong to your hospital record. Ask our reception for a code at your next visit, then link your record.</p>
            <Button asChild variant="soft" size="sm" className="mt-4">
              <Link href="/dashboard/link-record">Link my hospital record</Link>
            </Button>
          </Panel>
        )}
      </div>
    </div>
  );
}
