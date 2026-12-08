import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEMO_MODE } from "@/config/demo";
import { findManagedDoctor } from "@/server/booking/doctors";
import { loadDoctorEditor } from "@/server/booking/editor";
import { requireRole } from "@/server/session";
import { PhotoPanel, ProfileForm, PublishPanel } from "@/components/booking/profile-editor";
import { DaysOffPanel, WeeklyHoursPanel } from "@/components/booking/schedule-editor";
import { PageHeader } from "@/components/dashboard/page-header";

export const metadata: Metadata = { title: "Doctor" };

/** Admin: one doctor's hours, days off and public profile. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (DEMO_MODE) notFound();
  const { id } = await params;
  const { user } = await requireRole("admin", `/dashboard/doctors/${id}`);
  const doctor = await findManagedDoctor(user, id);
  if (!doctor) notFound();
  const editor = await loadDoctorEditor(doctor);
  return (
    <div>
      <PageHeader
        eyebrow="Admin · Doctors"
        title={editor.profile.displayName}
        description={doctor.disabledAt ? "This account is switched off." : "Changes here work as if the doctor made them, and are logged with your name."}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <WeeklyHoursPanel doctorId={doctor.id} hours={editor.hours} visitMinutes={editor.visitMinutes} />
          <DaysOffPanel doctorId={doctor.id} daysOff={editor.daysOff} today={editor.today} />
        </div>
        <div className="space-y-6">
          <PublishPanel doctorId={doctor.id} profile={editor.profile} />
          <ProfileForm doctorId={doctor.id} profile={editor.profile} />
          <PhotoPanel doctorId={doctor.id} profile={editor.profile} />
        </div>
      </div>
    </div>
  );
}
