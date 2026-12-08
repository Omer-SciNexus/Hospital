import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DEMO_MODE } from "@/config/demo";
import { addDays } from "@/lib/booking/time";
import { findManagedDoctor } from "@/server/booking/doctors";
import { loadDoctorEditor } from "@/server/booking/editor";
import { dayRange, listStaffVisits } from "@/server/booking/lists";
import { requireRole } from "@/server/session";
import { DaysOffPanel, WeeklyHoursPanel } from "@/components/booking/schedule-editor";
import { StaffVisitList } from "@/components/booking/staff-visit-list";
import { PageHeader } from "@/components/dashboard/page-header";
import { RoleGate } from "@/components/dashboard/role-gate";
import { ScheduleScreen } from "@/components/dashboard/clinical/doctor/schedule-screen";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Schedule" };

/** Days of visits shown at once. */
const DIARY_DAYS = 14;

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["doctor"]}>
        <ScheduleScreen />
      </RoleGate>
    );
  }
  const { user } = await requireRole("doctor", "/dashboard/schedule");
  const doctor = await findManagedDoctor(user, user.id);
  if (!doctor) notFound();
  const past = (await searchParams).view === "past";
  const editor = await loadDoctorEditor(doctor);
  const range = past ? dayRange(addDays(editor.today, -DIARY_DAYS), addDays(editor.today, -1)) : dayRange(editor.today, addDays(editor.today, DIARY_DAYS - 1));
  const visits = await listStaffVisits({ ...range, doctorId: doctor.id });

  return (
    <div>
      <PageHeader
        eyebrow="Doctor"
        title="My schedule"
        description="Your booked visits, weekly hours and days off. Times are hospital time."
        actions={
          <Button asChild variant="outline">
            <Link href="/dashboard/doctor-profile">My public profile</Link>
          </Button>
        }
      />
      {!editor.profile.published && (
        <p className="mb-6 max-w-3xl rounded-2xl bg-blue-50 p-4 text-sm text-blue-800 dark:bg-blue-950 dark:text-blue-200">
          Patients can&apos;t book you yet. Set your weekly hours below, then show your profile on the website under{" "}
          <Link href="/dashboard/doctor-profile" className="font-semibold underline">
            My public profile
          </Link>
          .
        </p>
      )}
      <div className="grid gap-8 xl:grid-cols-[1.1fr_1fr]">
        <section aria-labelledby="diary-title">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="diary-title" className="text-lg font-bold">
              {past ? `Past ${DIARY_DAYS} days` : `Next ${DIARY_DAYS} days`}
            </h2>
            <Button asChild variant="link" size="sm">
              <Link href={past ? "/dashboard/schedule" : "/dashboard/schedule?view=past"}>{past ? "Show coming visits" : "Show past visits"}</Link>
            </Button>
          </div>
          <StaffVisitList visits={past ? visits.reverse() : visits} as="doctor" today={editor.today} emptyText={past ? "No visits in the past two weeks." : "No booked visits in the next two weeks."} />
        </section>
        <div className="space-y-6">
          <WeeklyHoursPanel doctorId={doctor.id} hours={editor.hours} visitMinutes={editor.visitMinutes} />
          <DaysOffPanel doctorId={doctor.id} daysOff={editor.daysOff} today={editor.today} />
        </div>
      </div>
    </div>
  );
}
