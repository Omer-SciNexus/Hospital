import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { NewWardForm, WardAdminPanel } from "@/components/stays/wards-admin";
import { DEMO_MODE } from "@/config/demo";
import { requireRole } from "@/server/session";
import { listWardsForAdmin } from "@/server/stays/wards";

export const metadata: Metadata = { title: "Wards and beds" };

/** Admins set up the wards (each belongs to a department) and their beds. */
export default async function Page() {
  if (DEMO_MODE) notFound();
  await requireRole("admin", "/dashboard/wards");
  const wards = await listWardsForAdmin();
  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="Wards and beds"
        description="Each ward belongs to one department. Close a bed for cleaning or repair, or remove it for good. Only empty beds and wards can be closed."
      />
      <div className="max-w-4xl space-y-6">
        <NewWardForm />
        {wards.map((w) => (
          <WardAdminPanel key={w.id} ward={w} />
        ))}
      </div>
    </div>
  );
}
