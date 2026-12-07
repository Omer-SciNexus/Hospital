import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEMO_MODE } from "@/config/demo";
import { requireRole } from "@/server/session";
import { ReceptionDesk } from "@/components/patients/reception-desk";

export const metadata: Metadata = { title: "Reception" };

export default async function Page() {
  if (DEMO_MODE) notFound();
  await requireRole("reception", "/dashboard/reception");
  return <ReceptionDesk />;
}
