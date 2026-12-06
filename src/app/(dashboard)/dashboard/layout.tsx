import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { DEMO_MODE } from "@/config/demo";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Real mode: the demo dashboard runs on fake data in the browser, so it stays closed
  // until real accounts exist. A role left in browser storage must not reopen it.
  if (!DEMO_MODE) redirect("/sign-in");
  return <DashboardShell>{children}</DashboardShell>;
}
