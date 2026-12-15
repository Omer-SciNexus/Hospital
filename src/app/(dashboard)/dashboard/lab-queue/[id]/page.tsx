import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { LabCannotTest, LabEntryForm } from "@/components/lab/lab-entry";
import { LabOrderView } from "@/components/lab/lab-order-view";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/config/demo";
import { formatDay } from "@/lib/utils";
import { labOrderForEntry } from "@/server/lab/lab";
import { requireRole } from "@/server/session";

// The title never shows the patient's name (it lands in browser history).
export const metadata: Metadata = { title: "Lab order" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (DEMO_MODE) notFound();
  const { id } = await params;
  const { user } = await requireRole("lab", `/dashboard/lab-queue/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const entry = await labOrderForEntry(user.id, id);
  if (!entry) notFound();
  const { order, patient, fields } = entry;

  return (
    <div className="max-w-3xl">
      <Button asChild variant="link" size="sm" className="mb-4">
        <Link href="/dashboard/lab-queue">
          <ArrowLeft aria-hidden /> Lab queue
        </Link>
      </Button>
      <PageHeader eyebrow="Lab order" title={patient.name} description={`Born ${formatDay(patient.birthDate)} · Hospital number ${patient.mrn}. Check the sample label against these details.`} />
      {order.status === "ordered" ? (
        <div className="space-y-6">
          <Panel title={order.tests.join(", ")} description={`Ordered ${order.ordered} by ${order.orderedBy}${order.department ? ` · ${order.department}` : ""}${order.urgent ? " · Urgent" : ""}`}>
            {order.note && (
              <p className="mb-4 rounded-xl bg-muted px-4 py-3 text-sm">
                <span className="font-semibold">Note:</span> {order.note}
              </p>
            )}
            <LabEntryForm orderId={order.id} fields={fields} />
          </Panel>
          <LabCannotTest orderId={order.id} />
        </div>
      ) : (
        <LabOrderView order={order} />
      )}
    </div>
  );
}
