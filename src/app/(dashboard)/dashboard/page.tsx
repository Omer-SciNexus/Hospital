import { AccountOverview } from "@/components/account/account-overview";
import { DemoDashboardHome } from "@/components/dashboard/demo-home";
import { DEMO_MODE } from "@/config/demo";
import { requireSession } from "@/server/session";

export default async function DashboardHome({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  if (DEMO_MODE) return <DemoDashboardHome />;
  const { user } = await requireSession("/dashboard");
  const { welcome } = await searchParams;
  return <AccountOverview name={user.name} welcome={welcome === "1"} />;
}
