import "server-only";
import { HOSPITAL_TIME_ZONE } from "@/config/booking";
import { formatDayKey, zonedParts } from "@/lib/booking/time";
import type { ProfileData } from "@/components/booking/profile-editor";
import type { DaysOffRow } from "@/components/booking/schedule-editor";
import { getDb } from "../db";
import { ensureProfile, photoUrl } from "./doctors";

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Everything the hours, days off and profile editors show for one doctor. */
export async function loadDoctorEditor(doctor: { id: string; name: string; departments: string[] }) {
  const profile = await ensureProfile(doctor);
  const today = zonedParts(new Date(), HOSPITAL_TIME_ZONE).day;
  const db = getDb();
  const [hours, daysOff, photo] = await Promise.all([
    db.weeklyHours.findMany({ where: { doctorId: doctor.id }, select: { weekday: true, startMinute: true, endMinute: true }, orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] }),
    db.daysOff.findMany({ where: { doctorId: doctor.id, lastDay: { gte: new Date(today) } }, orderBy: { firstDay: "asc" } }),
    db.doctorPhoto.findUnique({ where: { userId: doctor.id }, select: { updatedAt: true } }),
  ]);

  const profileData: ProfileData = {
    displayName: profile.displayName,
    title: profile.title,
    bio: profile.bio,
    languages: profile.languages,
    education: profile.education,
    slug: profile.slug,
    published: profile.published,
    photo: photoUrl(profile.slug, photo?.updatedAt),
    departments: doctor.departments,
  };
  const daysOffRows = daysOff.map(daysOffRow);
  return { today, hours, visitMinutes: profile.visitMinutes, daysOff: daysOffRows, profile: profileData, hasHours: hours.length > 0 };
}

/** One row of the days off list, as the schedule screen shows it. */
export function daysOffRow(d: { id: string; firstDay: Date; lastDay: Date; note: string }): DaysOffRow {
  const [first, last] = [day(d.firstDay), day(d.lastDay)];
  return { id: d.id, firstDay: first, lastDay: last, note: d.note, label: first === last ? formatDayKey(first, "long") : `${formatDayKey(first)} – ${formatDayKey(last, "long")}` };
}
