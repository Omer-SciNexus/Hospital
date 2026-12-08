import type { Metadata } from "next";
import { DEMO_MODE } from "@/config/demo";
import { listMyVisits } from "@/server/booking/lists";
import { getDb } from "@/server/db";
import { requireRole } from "@/server/session";
import { MyVisits } from "@/components/booking/my-visits";
import { RoleGate } from "@/components/dashboard/role-gate";
import { AppointmentsScreen } from "@/components/dashboard/patient/appointments-screen";

export const metadata: Metadata = { title: "Appointments" };

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["patient"]}>
        <AppointmentsScreen />
      </RoleGate>
    );
  }
  const { user } = await requireRole("patient", "/dashboard/appointments");
  const [visits, record] = await Promise.all([listMyVisits(user.id), getDb().patient.findUnique({ where: { userId: user.id }, select: { id: true } })]);
  return <MyVisits visits={visits} linked={!!record} />;
}
