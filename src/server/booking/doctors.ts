import "server-only";
import { randomInt } from "node:crypto";
import { BOOKING_DAYS_AHEAD, BOOKING_MIN_NOTICE_HOURS, DEFAULT_VISIT_MINUTES, HOSPITAL_TIME_ZONE } from "@/config/booking";
import { hasRole } from "@/config/roles";
import { slugify } from "@/lib/booking/schemas";
import { bookingWindow, type SlotRules } from "@/lib/booking/slots";
import { addDays } from "@/lib/booking/time";
import { getDb } from "../db";
import type { SignedIn } from "../session";

/** Doctor accounts that work: doctor role and not switched off. */
export const activeDoctor = { roles: { has: "doctor" }, disabledAt: null } as const;

/** True when `actor` may change this doctor's hours, days off and profile: the doctor or an admin. */
export function canManageDoctor(actor: SignedIn["user"], doctorId: string) {
  return hasRole(actor.roles, "admin") || (actor.id === doctorId && hasRole(actor.roles, "doctor"));
}

/** A doctor account an admin or the doctor may manage, or null. */
export async function findManagedDoctor(actor: SignedIn["user"], doctorId: string) {
  if (!canManageDoctor(actor, doctorId)) return null;
  return getDb().user.findFirst({ where: { id: doctorId, roles: { has: "doctor" } }, select: { id: true, name: true, departments: true, disabledAt: true } });
}

function defaultDisplayName(name: string) {
  return /^(dr|prof)\b/i.test(name.trim()) ? name.trim() : `Dr. ${name.trim()}`;
}

/** The doctor's profile, made (unpublished) the first time it is needed. */
export async function ensureProfile(doctor: { id: string; name: string }) {
  const db = getDb();
  const existing = await db.doctorProfile.findUnique({ where: { userId: doctor.id } });
  if (existing) return existing;
  const base = slugify(doctor.name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${randomInt(100, 1000)}`;
    try {
      return await db.doctorProfile.create({
        data: { userId: doctor.id, slug, displayName: defaultDisplayName(doctor.name), visitMinutes: DEFAULT_VISIT_MINUTES },
      });
    } catch (error) {
      // Slug taken (or the profile was made at the same moment): try again.
      const again = await db.doctorProfile.findUnique({ where: { userId: doctor.id } });
      if (again) return again;
      if (attempt === 4) throw error;
    }
  }
  throw new Error("Profile not created");
}

const day = (date: Date) => date.toISOString().slice(0, 10);

/** Everything needed to work out a doctor's free times, read from the database. */
export async function loadSlotRules(doctorId: string, visitMinutes: number, now = new Date(), ignoreVisitId?: string): Promise<SlotRules> {
  const db = getDb();
  const base = { now, timeZone: HOSPITAL_TIME_ZONE, daysAhead: BOOKING_DAYS_AHEAD };
  const { first, last } = bookingWindow(base);
  const [hours, daysOff, busy] = await Promise.all([
    db.weeklyHours.findMany({ where: { doctorId }, select: { weekday: true, startMinute: true, endMinute: true } }),
    db.daysOff.findMany({ where: { doctorId, lastDay: { gte: new Date(first) }, firstDay: { lte: new Date(last) } }, select: { firstDay: true, lastDay: true } }),
    db.appointment.findMany({
      where: {
        doctorId,
        status: { not: "cancelled" },
        endsAt: { gt: now },
        startsAt: { lt: new Date(`${addDays(last, 2)}T00:00:00Z`) },
        ...(ignoreVisitId ? { id: { not: ignoreVisitId } } : {}),
      },
      select: { startsAt: true, endsAt: true },
    }),
  ]);
  return {
    ...base,
    hours,
    visitMinutes,
    daysOff: daysOff.map((d) => ({ firstDay: day(d.firstDay), lastDay: day(d.lastDay) })),
    busy,
    minNoticeMinutes: BOOKING_MIN_NOTICE_HOURS * 60,
  };
}

/** Address of the profile photo; the version makes browsers fetch a new photo after a change. */
export function photoUrl(slug: string, updatedAt: Date | null | undefined) {
  return updatedAt ? `/api/doctors/${slug}/photo?v=${updatedAt.getTime()}` : undefined;
}

const publicSelect = {
  slug: true,
  displayName: true,
  title: true,
  bio: true,
  languages: true,
  education: true,
  visitMinutes: true,
  user: { select: { id: true, departments: true, doctorPhoto: { select: { updatedAt: true } } } },
} as const;

export interface PublicDoctor {
  id: string;
  slug: string;
  name: string;
  title: string;
  bio: string;
  languages: string[];
  education: string[];
  departments: string[];
  visitMinutes: number;
  photo?: string;
}

type PublicRow = { slug: string; displayName: string; title: string; bio: string; languages: string[]; education: string[]; visitMinutes: number; user: { id: string; departments: string[]; doctorPhoto: { updatedAt: Date } | null } };

function toPublic(row: PublicRow): PublicDoctor {
  return {
    id: row.user.id,
    slug: row.slug,
    name: row.displayName,
    title: row.title,
    bio: row.bio,
    languages: row.languages,
    education: row.education,
    departments: row.user.departments,
    visitMinutes: row.visitMinutes,
    photo: photoUrl(row.slug, row.user.doctorPhoto?.updatedAt),
  };
}

/** Published profiles of working doctors, for the website. */
export async function listPublicDoctors(): Promise<PublicDoctor[]> {
  const rows = await getDb().doctorProfile.findMany({ where: { published: true, user: activeDoctor }, select: publicSelect, orderBy: { displayName: "asc" } });
  return rows.map(toPublic);
}

/** One published profile, or null. */
export async function getPublicDoctor(slug: string): Promise<PublicDoctor | null> {
  const row = await getDb().doctorProfile.findFirst({ where: { slug, published: true, user: activeDoctor }, select: publicSelect });
  return row ? toPublic(row) : null;
}
