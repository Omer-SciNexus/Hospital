import { AccountOverview } from "@/components/account/account-overview";
import { StaffOverview } from "@/components/account/staff-overview";
import { DemoDashboardHome } from "@/components/dashboard/demo-home";
import { DEMO_MODE } from "@/config/demo";
import { hasRole, isStaff } from "@/config/roles";
import { requireSession } from "@/server/session";

export default async function DashboardHome({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  if (DEMO_MODE) return <DemoDashboardHome />;
  const { user } = await requireSession("/dashboard");
  if (isStaff(user.roles)) return <StaffOverview name={user.name} isAdmin={hasRole(user.roles, "admin")} />;
  const { welcome } = await searchParams;
  return <AccountOverview name={user.name} welcome={welcome === "1"} />;
}
