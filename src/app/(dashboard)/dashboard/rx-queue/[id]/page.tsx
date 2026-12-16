import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { HandOutForm } from "@/components/prescriptions/prescription-forms";
import { PrescriptionView } from "@/components/prescriptions/prescription-view";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/config/demo";
import { formatDay } from "@/lib/utils";
import { fillForPharmacy } from "@/server/prescriptions/prescriptions";
import { requireRole } from "@/server/session";

// The title never shows the patient's name (it lands in browser history).
export const metadata: Metadata = { title: "Hand-out" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (DEMO_MODE) notFound();
  const { id } = await params;
  const { user } = await requireRole("pharmacist", `/dashboard/rx-queue/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const entry = await fillForPharmacy(user.id, id);
  if (!entry) notFound();
  const { fill, prescription, patient, allergies } = entry;

  return (
    <div className="max-w-3xl">
      <Button asChild variant="link" size="sm" className="mb-4">
        <Link href="/dashboard/rx-queue">
          <ArrowLeft aria-hidden /> Pharmacy queue
        </Link>
      </Button>
      <PageHeader
        eyebrow={fill.kind === "repeat" ? "Repeat hand-out" : "First hand-out"}
        title={patient.name}
        description={`Born ${formatDay(patient.birthDate)} · Hospital number ${patient.mrn}. Check these against the person's ID.`}
      />
      <div className="space-y-6">
        <Panel title="Allergies on the record">
          {allergies.length === 0 ? (
            <p className="text-sm text-muted-foreground">None recorded. Ask the person when you hand out.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm" aria-label="Allergies">
              {allergies.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
        </Panel>
        <PrescriptionView rx={prescription} />
        {fill.status === "to_dispense" ? (
          <Panel title="Hand out">
            <HandOutForm fillId={fill.id} />
          </Panel>
        ) : (
          <p className="text-sm text-muted-foreground">This hand-out is finished. Nothing to do here.</p>
        )}
      </div>
    </div>
  );
}
