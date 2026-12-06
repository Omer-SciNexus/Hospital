import type { Metadata } from "next";
import { AccountShell } from "@/components/account/account-shell";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { DEMO_MODE } from "@/config/demo";
import { requireSession } from "@/server/session";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  if (DEMO_MODE) return <DashboardShell>{children}</DashboardShell>;
  // Each page checks the session again: a layout alone does not protect its pages.
  const { user } = await requireSession();
  return (
    <AccountShell name={user.name} roles={user.roles ?? []}>
      {children}
    </AccountShell>
  );
}
