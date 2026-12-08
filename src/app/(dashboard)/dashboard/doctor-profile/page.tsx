import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DEMO_MODE } from "@/config/demo";
import { findManagedDoctor } from "@/server/booking/doctors";
import { loadDoctorEditor } from "@/server/booking/editor";
import { requireRole } from "@/server/session";
import { PhotoPanel, ProfileForm, PublishPanel } from "@/components/booking/profile-editor";
import { PageHeader } from "@/components/dashboard/page-header";

export const metadata: Metadata = { title: "My public profile" };

export default async function Page() {
  if (DEMO_MODE) notFound();
  const { user } = await requireRole("doctor", "/dashboard/doctor-profile");
  const doctor = await findManagedDoctor(user, user.id);
  if (!doctor) notFound();
  const { profile, hasHours } = await loadDoctorEditor(doctor);
  return (
    <div>
      <PageHeader eyebrow="Doctor" title="My public profile" description="Your page on the hospital website, where patients book you." />
      <div className="grid max-w-6xl gap-6 lg:grid-cols-[1.5fr_1fr]">
        <ProfileForm doctorId={doctor.id} profile={profile} />
        <div className="space-y-6">
          <PublishPanel doctorId={doctor.id} profile={profile} />
          {!hasHours && <p className="rounded-2xl bg-muted p-4 text-sm">You have no weekly hours yet, so patients will see no free times. Set them under My schedule.</p>}
          <PhotoPanel doctorId={doctor.id} profile={profile} />
        </div>
      </div>
    </div>
  );
}
