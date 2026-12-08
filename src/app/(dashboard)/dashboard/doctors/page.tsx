import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { departmentsBySlug } from "@/config/departments";
import { DEMO_MODE } from "@/config/demo";
import { getDb } from "@/server/db";
import { requireRole } from "@/server/session";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Doctors" };

/** Admin: every doctor account, with the state of their profile and hours. */
export default async function Page() {
  if (DEMO_MODE) notFound();
  await requireRole("admin", "/dashboard/doctors");
  const doctors = await getDb().user.findMany({
    where: { roles: { has: "doctor" } },
    select: {
      id: true,
      name: true,
      departments: true,
      disabledAt: true,
      doctorProfile: { select: { published: true, displayName: true } },
      _count: { select: { weeklyHours: true } },
    },
    orderBy: { name: "asc" },
  });
  return (
    <div>
      <PageHeader eyebrow="Admin" title="Doctors" description="Weekly hours and public profiles. Doctors can change their own; admins can change any." />
      {doctors.length === 0 ? (
        <p className="text-sm text-muted-foreground">No doctor accounts yet. Invite one under Staff accounts.</p>
      ) : (
        <ul className="max-w-4xl divide-y divide-border rounded-2xl border border-border bg-surface shadow-soft" aria-label="Doctor accounts">
          {doctors.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <Link href={`/dashboard/doctors/${d.id}`} className="font-semibold hover:underline">
                  {d.doctorProfile?.displayName ?? d.name}
                </Link>
                <p className="text-xs text-muted-foreground">{d.departments.map((s) => departmentsBySlug[s]?.name ?? s).join(", ") || "No department"}</p>
              </div>
              {d.disabledAt ? (
                <Badge variant="red">Switched off</Badge>
              ) : (
                <>
                  <Badge variant={d.doctorProfile?.published ? "green" : "muted"}>{d.doctorProfile?.published ? "On the website" : "Not on the website"}</Badge>
                  <Badge variant={d._count.weeklyHours ? "brand" : "muted"}>{d._count.weeklyHours ? "Has hours" : "No hours"}</Badge>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
