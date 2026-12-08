import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { departments, departmentsBySlug } from "@/config/departments";
import { DEMO_MODE } from "@/config/demo";
import { addDays, formatDayKey, isDay } from "@/lib/booking/time";
import { dayRange, listStaffVisits, todayInHospital } from "@/server/booking/lists";
import { requireRole } from "@/server/session";
import { StaffVisitList } from "@/components/booking/staff-visit-list";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";

export const metadata: Metadata = { title: "Visits" };

type Props = { searchParams: Promise<{ day?: string; department?: string }> };

/** Reception: all booked visits of one day, to check patients in. */
export default async function Page({ searchParams }: Props) {
  if (DEMO_MODE) notFound();
  await requireRole("reception", "/dashboard/visits");
  const params = await searchParams;
  const today = todayInHospital();
  const day = typeof params.day === "string" && isDay(params.day) ? params.day : today;
  const department = typeof params.department === "string" && departmentsBySlug[params.department] ? params.department : "";
  const visits = await listStaffVisits({ ...dayRange(day), department: department || undefined });
  const link = (d: string) => `/dashboard/visits?day=${d}${department ? `&department=${department}` : ""}`;

  return (
    <div>
      <PageHeader eyebrow="Reception" title="Visits" description="Booked visits for one day. Check patients in when they arrive. Times are hospital time." />
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-1">
          <Button asChild variant="ghost" size="icon" aria-label="Day before">
            <Link href={link(addDays(day, -1))}>
              <ChevronLeft aria-hidden />
            </Link>
          </Button>
          <p className="min-w-44 text-center font-bold">{formatDayKey(day, "long")}</p>
          <Button asChild variant="ghost" size="icon" aria-label="Next day">
            <Link href={link(addDays(day, 1))}>
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="v-day">Day</Label>
            <Input id="v-day" name="day" type="date" defaultValue={day} className="w-40" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="v-department">Department</Label>
            <NativeSelect id="v-department" name="department" defaultValue={department} className="w-56">
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Button type="submit" variant="soft">
            Show
          </Button>
          {day !== today && (
            <Button asChild variant="link">
              <Link href={department ? `/dashboard/visits?department=${department}` : "/dashboard/visits"}>Today</Link>
            </Button>
          )}
        </form>
      </div>
      <div className="max-w-4xl">
        <StaffVisitList visits={visits} as="reception" today={today} emptyText="No visits booked on this day." />
      </div>
    </div>
  );
}
