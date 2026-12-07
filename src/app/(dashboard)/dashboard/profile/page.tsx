import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEMO_MODE } from "@/config/demo";
import { getDb } from "@/server/db";
import { getContactDetails } from "@/server/privacy/profile";
import { requireRole } from "@/server/session";
import { ContactDetailsForm } from "@/components/account/contact-details-form";

export const metadata: Metadata = { title: "My profile" };

export default async function Page() {
  if (DEMO_MODE) notFound();
  const { user } = await requireRole("patient", "/dashboard/profile");
  const [initial, record] = await Promise.all([getContactDetails(user.id), getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true } })]);
  return <ContactDetailsForm initial={initial} linked={!!record} />;
}
