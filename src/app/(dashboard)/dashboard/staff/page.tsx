import type { Metadata } from "next";
import { StaffAdmin } from "@/components/account/staff-admin";
import { AdminStaff } from "@/components/dashboard/admin/staff";
import { RoleGate } from "@/components/dashboard/role-gate";
import { DEMO_MODE } from "@/config/demo";
import { STAFF_ROLES } from "@/config/roles";
import { getDb } from "@/server/db";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "Staff" };

export default async function Page() {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["admin"]}>
        <AdminStaff />
      </RoleGate>
    );
  }

  const { user: admin } = await requireRole("admin", "/dashboard/staff");
  const db = getDb();
  const [staff, invites] = await Promise.all([
    db.user.findMany({
      where: { roles: { hasSome: [...STAFF_ROLES] } },
      select: { id: true, name: true, email: true, roles: true, departments: true, twoFactorEnabled: true, disabledAt: true },
      orderBy: { name: "asc" },
    }),
    db.staffInvite.findMany({
      where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true, roles: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <StaffAdmin
      staff={staff.map(({ disabledAt, ...s }) => ({ ...s, disabled: !!disabledAt, isSelf: s.id === admin.id }))}
      invites={invites.map((i) => ({ ...i, expiresAt: i.expiresAt.toISOString() }))}
    />
  );
}
