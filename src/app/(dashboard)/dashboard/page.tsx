import { AccountOverview } from "@/components/account/account-overview";
import { StaffOverview } from "@/components/account/staff-overview";
import { DemoDashboardHome } from "@/components/dashboard/demo-home";
import { clinicalRoleOf } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { hasRole, isStaff } from "@/config/roles";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";

export default async function DashboardHome({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  if (DEMO_MODE) return <DemoDashboardHome />;
  const { user } = await requireSession("/dashboard");
  if (isStaff(user.roles)) {
    const isAdmin = hasRole(user.roles, "admin");
    const reviewsWaiting = isAdmin ? await getDb().emergencyAccess.count({ where: { reviewedAt: null } }) : 0;
    return (
      <StaffOverview
        name={user.name}
        isAdmin={isAdmin}
        isReception={hasRole(user.roles, "reception")}
        isClinical={!!clinicalRoleOf(user.roles)}
        reviewsWaiting={reviewsWaiting}
      />
    );
  }
  const { welcome } = await searchParams;
  const record = await getDb().patient.findUnique({ where: { userId: user.id }, select: { mrn: true } });
  return <AccountOverview name={user.name} welcome={welcome === "1"} mrn={record?.mrn ?? null} />;
}
