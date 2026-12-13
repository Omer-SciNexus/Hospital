import "server-only";
import { HOSPITAL_TIME_ZONE, type AppointmentStatus } from "@/config/booking";
import { departmentsBySlug } from "@/config/departments";
import { patientCanChange } from "@/lib/booking/slots";
import { addDays, formatDay, formatTime, zonedParts, zonedTimeToUtc } from "@/lib/booking/time";
import { getDb } from "../db";

const cancelledByLabels: Record<string, string> = {
  patient: "Cancelled by you",
  family: "Cancelled by a family member",
  doctor: "Cancelled by the hospital",
  reception: "Cancelled by the hospital",
  admin: "Cancelled by the hospital",
  account_deleted: "Cancelled",
};

/** Start of `day` and of the day after `lastDay`, in hospital time, as UTC instants. */
export function dayRange(day: string, lastDay = day) {
  return {
    from: zonedTimeToUtc(day, 0, HOSPITAL_TIME_ZONE) ?? new Date(`${day}T00:00:00Z`),
    to: zonedTimeToUtc(addDays(lastDay, 1), 0, HOSPITAL_TIME_ZONE) ?? new Date(`${addDays(lastDay, 1)}T00:00:00Z`),
  };
}

export const todayInHospital = () => zonedParts(new Date(), HOSPITAL_TIME_ZONE).day;

/* ------------------------------------------------------------------ patients */

export interface MyVisit {
  id: string;
  ref: string;
  day: string;
  time: string;
  status: AppointmentStatus;
  statusNote?: string;
  department: string;
  place?: string;
  doctorName: string;
  doctorSlug?: string;
  reason: string;
  canChange: boolean;
  upcoming: boolean;
}

/** The patient's own visits: upcoming first (soonest first), then the last year of past ones. */
export async function listMyVisits(userId: string): Promise<MyVisit[]> {
  const now = new Date();
  const since = new Date(now.getTime() - 365 * 24 * 60 * 60_000);
  const rows = await getDb().appointment.findMany({
    where: { userId, startsAt: { gte: since } },
    select: {
      id: true,
      ref: true,
      startsAt: true,
      endsAt: true,
      status: true,
      department: true,
      reason: true,
      cancelledBy: true,
      doctor: { select: { name: true, doctorProfile: { select: { displayName: true, slug: true, published: true } } } },
    },
    orderBy: { startsAt: "asc" },
    take: 200,
  });
  return rows
    .map((v) => {
      const dept = departmentsBySlug[v.department];
      const upcoming = v.endsAt > now && v.status !== "cancelled";
      return {
        id: v.id,
        ref: v.ref,
        day: formatDay(v.startsAt, HOSPITAL_TIME_ZONE),
        time: formatTime(v.startsAt, HOSPITAL_TIME_ZONE),
        status: v.status as AppointmentStatus,
        statusNote: v.status === "cancelled" ? (cancelledByLabels[v.cancelledBy ?? ""] ?? "Cancelled") : undefined,
        department: dept?.name ?? v.department,
        place: dept?.location,
        doctorName: v.doctor.doctorProfile?.displayName ?? v.doctor.name,
        doctorSlug: v.doctor.doctorProfile?.published ? v.doctor.doctorProfile.slug : undefined,
        reason: v.reason,
        canChange: v.status === "booked" && patientCanChange(v.startsAt, now),
        upcoming,
        at: v.startsAt.getTime(),
      };
    })
    .sort((a, b) => (a.upcoming === b.upcoming ? (a.upcoming ? a.at - b.at : b.at - a.at) : a.upcoming ? -1 : 1))
    .map((v) => {
      const { at, ...visit } = v;
      void at;
      return visit;
    });
}

/* ------------------------------------------------------------------ staff */

export interface StaffVisit {
  id: string;
  ref: string;
  day: string;
  dayLabel: string;
  time: string;
  endTime: string;
  started: boolean;
  status: AppointmentStatus;
  department: string;
  doctorId: string;
  doctorName: string;
  reason: string;
  patient: { name: string; phone?: string; mrn?: string; patientId?: string } | null;
}

/** Visits in a time range for a doctor's diary or the reception list. Cancelled ones only if asked. */
export async function listStaffVisits({
  from,
  to,
  doctorId,
  department,
  withCancelled = false,
}: {
  from: Date;
  to: Date;
  doctorId?: string;
  department?: string;
  withCancelled?: boolean;
}): Promise<StaffVisit[]> {
  const now = new Date();
  const rows = await getDb().appointment.findMany({
    where: {
      startsAt: { gte: from, lt: to },
      ...(doctorId ? { doctorId } : {}),
      ...(department ? { department } : {}),
      ...(withCancelled ? {} : { status: { not: "cancelled" } }),
    },
    select: {
      id: true,
      ref: true,
      startsAt: true,
      endsAt: true,
      status: true,
      department: true,
      reason: true,
      doctorId: true,
      doctor: { select: { name: true, doctorProfile: { select: { displayName: true } } } },
      user: { select: { name: true, contactDetails: { select: { phone: true } } } },
      patient: { select: { id: true, mrn: true, givenName: true, familyName: true } },
    },
    orderBy: { startsAt: "asc" },
    take: 500,
  });
  return rows.map((v) => ({
    id: v.id,
    ref: v.ref,
    day: zonedParts(v.startsAt, HOSPITAL_TIME_ZONE).day,
    dayLabel: formatDay(v.startsAt, HOSPITAL_TIME_ZONE),
    time: formatTime(v.startsAt, HOSPITAL_TIME_ZONE),
    endTime: formatTime(v.endsAt, HOSPITAL_TIME_ZONE),
    started: v.startsAt <= now,
    status: v.status as AppointmentStatus,
    department: departmentsBySlug[v.department]?.name ?? v.department,
    doctorId: v.doctorId,
    doctorName: v.doctor.doctorProfile?.displayName ?? v.doctor.name,
    reason: v.reason,
    patient:
      v.user || v.patient
        ? {
            name: v.patient ? `${v.patient.givenName} ${v.patient.familyName}` : (v.user?.name ?? ""),
            phone: v.user?.contactDetails?.phone ?? undefined,
            mrn: v.patient?.mrn,
            patientId: v.patient?.id,
          }
        : null,
  }));
}
