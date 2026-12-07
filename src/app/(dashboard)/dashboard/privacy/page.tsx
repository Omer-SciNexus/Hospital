import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEMO_MODE } from "@/config/demo";
import { hasRole, isStaff } from "@/config/roles";
import { site } from "@/config/site";
import { getDb } from "@/server/db";
import { listRecordAccess } from "@/server/privacy/profile";
import { requireSession } from "@/server/session";
import { PrivacyCenter } from "@/components/account/privacy-center";

export const metadata: Metadata = { title: "Privacy & my data" };

export default async function Page() {
  if (DEMO_MODE) notFound();
  const { user } = await requireSession("/dashboard/privacy");
  const record = hasRole(user.roles, "patient") ? await getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true } }) : null;
  const accessLog = record ? await listRecordAccess(record.id) : null;
  return <PrivacyCenter accessLog={accessLog} linked={!!record} canDelete={!isStaff(user.roles)} dpoEmail={site.email} />;
}
