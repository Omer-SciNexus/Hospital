import { AccountOverview } from "@/components/account/account-overview";
import { StaffOverview } from "@/components/account/staff-overview";
import { DemoDashboardHome } from "@/components/dashboard/demo-home";
import { clinicalRoleOf } from "@/config/access";
import { DEMO_MODE } from "@/config/demo";
import { hasRole, isStaff } from "@/config/roles";
import { dayRange, listMyVisits, todayInHospital } from "@/server/booking/lists";
import { getDb } from "@/server/db";
import { requireSession } from "@/server/session";
import { countHandoversWaiting } from "@/server/stays/handover";
import { vitalsToReviewFor } from "@/server/vitals/vitals";

export default async function DashboardHome({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  if (DEMO_MODE) return <DemoDashboardHome />;
  const { user } = await requireSession("/dashboard");
  if (isStaff(user.roles)) {
    const isAdmin = hasRole(user.roles, "admin");
    const isReception = hasRole(user.roles, "reception");
    const isDoctor = hasRole(user.roles, "doctor");
    const isLab = hasRole(user.roles, "lab");
    const isPharmacist = hasRole(user.roles, "pharmacist");
    const today = dayRange(todayInHospital());
    const isClinical = !!clinicalRoleOf(user.roles);
    const isNurse = hasRole(user.roles, "nurse");
    const viewer = { id: user.id, roles: user.roles ?? [], departments: user.departments ?? [] };
    const [reviewsWaiting, visitsToday, labWaiting, pharmacyWaiting, scoresWaiting, handoversWaiting] = await Promise.all([
      isAdmin ? getDb().emergencyAccess.count({ where: { reviewedAt: null } }) : 0,
      isReception || isDoctor
        ? getDb().appointment.count({ where: { status: { not: "cancelled" }, startsAt: { gte: today.from, lt: today.to }, ...(isReception ? {} : { doctorId: user.id }) } })
        : 0,
      isLab ? getDb().labOrder.count({ where: { status: "ordered" } }) : 0,
      isPharmacist ? getDb().prescriptionFill.count({ where: { status: "to_dispense" } }) : 0,
      isClinical ? vitalsToReviewFor(viewer).then((list) => list.length) : 0,
      isNurse ? countHandoversWaiting(viewer) : 0,
    ]);
    return (
      <StaffOverview
        name={user.name}
        isAdmin={isAdmin}
        isReception={isReception}
        isClinical={isClinical}
        scoresWaiting={scoresWaiting}
        isNurse={isNurse}
        handoversWaiting={handoversWaiting}
        isDoctor={isDoctor}
        isLab={isLab}
        isPharmacist={isPharmacist}
        pharmacyWaiting={pharmacyWaiting}
        labWaiting={labWaiting}
        reviewsWaiting={reviewsWaiting}
        visitsToday={visitsToday}
      />
    );
  }
  const { welcome } = await searchParams;
  const [record, visits] = await Promise.all([getDb().patient.findUnique({ where: { userId: user.id }, select: { mrn: true } }), listMyVisits(user.id)]);
  const next = visits.find((v) => v.upcoming && v.status === "booked");
  return (
    <AccountOverview
      name={user.name}
      welcome={welcome === "1"}
      mrn={record?.mrn ?? null}
      nextVisit={next ? { day: next.day, time: next.time, doctorName: next.doctorName } : null}
    />
  );
}
