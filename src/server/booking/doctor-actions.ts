"use server";

import { revalidatePath } from "next/cache";
import sharp from "sharp";
import { z } from "zod";
import { HOSPITAL_TIME_ZONE, PHOTO_HEIGHT, PHOTO_WIDTH } from "@/config/booking";
import { daysOffSchema, doctorProfileSchema, scheduleSchema, type DaysOffInput, type DoctorProfileInput, type ScheduleInput } from "@/lib/booking/schemas";
import type { HoursBlock } from "@/lib/booking/slots";
import { zonedParts } from "@/lib/booking/time";
import { audit } from "../audit";
import { getDb } from "../db";
import { requireSession } from "../session";
import type { DaysOffRow } from "@/components/booking/schedule-editor";
import { ensureProfile, findManagedDoctor } from "./doctors";
import { daysOffRow } from "./editor";

type Done = { ok: true; warning?: string } | { ok: false; error: string };

/** The photo arrives already made smaller in the browser; this is the most the server takes. */
const PHOTO_UPLOAD_MAX_BYTES = 900 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

async function managedDoctor(doctorId: string) {
  const { user } = await requireSession("/dashboard");
  if (typeof doctorId !== "string" || !doctorId) return { user, doctor: null };
  return { user, doctor: await findManagedDoctor(user, doctorId) };
}

function refresh(doctorId: string, slug?: string) {
  revalidatePath("/dashboard/schedule");
  revalidatePath("/dashboard/doctor-profile");
  revalidatePath(`/dashboard/doctors/${doctorId}`);
  revalidatePath("/doctors");
  if (slug) revalidatePath(`/doctors/${slug}`);
}

const actorRole = (userId: string, doctorId: string) => (userId === doctorId ? "doctor" : "admin");

/** Booked visits from now on that no longer fit the hours or fall on days off. */
async function visitsOutsideHours(doctorId: string, hours: HoursBlock[]) {
  const upcoming = await getDb().appointment.findMany({ where: { doctorId, status: "booked", startsAt: { gt: new Date() } }, select: { startsAt: true, endsAt: true } });
  return upcoming.filter((v) => {
    const start = zonedParts(v.startsAt, HOSPITAL_TIME_ZONE);
    const end = start.minute + Math.round((v.endsAt.getTime() - v.startsAt.getTime()) / 60_000);
    return !hours.some((b) => b.weekday === start.weekday && b.startMinute <= start.minute && end <= b.endMinute);
  }).length;
}

const outsideWarning = (n: number, what: string) =>
  n ? `${n} booked ${n === 1 ? "visit is" : "visits are"} ${what}. They stay booked: please cancel ${n === 1 ? "it" : "them"} in the visit list so the ${n === 1 ? "patient is" : "patients are"} told.` : undefined;

/* ------------------------------------------------------------------ hours and days off */

export async function saveSchedule(doctorId: string, input: ScheduleInput): Promise<Done> {
  const { user, doctor } = await managedDoctor(doctorId);
  if (!doctor) return { ok: false, error: "You can't change this doctor's hours." };
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the hours" };
  const { hours, visitMinutes } = parsed.data;

  const profile = await ensureProfile(doctor);
  const db = getDb();
  await db.$transaction([
    db.weeklyHours.deleteMany({ where: { doctorId } }),
    db.weeklyHours.createMany({ data: hours.map((b) => ({ doctorId, weekday: b.weekday, startMinute: b.startMinute, endMinute: b.endMinute })) }),
    db.doctorProfile.update({ where: { userId: doctorId }, data: { visitMinutes } }),
  ]);
  await audit({ action: "doctor.hours_updated", actorId: user.id, actorRole: actorRole(user.id, doctorId), targetType: "user", targetId: doctorId, details: { blocks: hours.length, visitMinutes } });
  refresh(doctorId, profile.slug);
  return { ok: true, warning: outsideWarning(await visitsOutsideHours(doctorId, hours), "outside the new hours") };
}

/** Returns the new row too, so the list shows it even before the page refresh arrives. */
export async function addDaysOff(doctorId: string, input: DaysOffInput): Promise<Done & { row?: DaysOffRow }> {
  const { user, doctor } = await managedDoctor(doctorId);
  if (!doctor) return { ok: false, error: "You can't change this doctor's days off." };
  const parsed = daysOffSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the dates" };
  const { firstDay, lastDay, note } = parsed.data;
  const today = zonedParts(new Date(), HOSPITAL_TIME_ZONE).day;
  if (lastDay < today) return { ok: false, error: "These days are in the past." };

  const db = getDb();
  const created = await db.daysOff.create({ data: { doctorId, firstDay: new Date(firstDay), lastDay: new Date(lastDay), note } });
  await audit({ action: "doctor.days_off_added", actorId: user.id, actorRole: actorRole(user.id, doctorId), targetType: "user", targetId: doctorId, details: { daysOffId: created.id } });

  const booked = await db.appointment.findMany({ where: { doctorId, status: "booked", startsAt: { gt: new Date() } }, select: { startsAt: true } });
  const clashes = booked.filter((v) => {
    const day = zonedParts(v.startsAt, HOSPITAL_TIME_ZONE).day;
    return firstDay <= day && day <= lastDay;
  }).length;
  refresh(doctorId);
  return { ok: true, warning: outsideWarning(clashes, "on these days"), row: daysOffRow(created) };
}

export async function removeDaysOff(doctorId: string, id: string): Promise<Done> {
  const { user, doctor } = await managedDoctor(doctorId);
  if (!doctor || !z.uuid().safeParse(id).success) return { ok: false, error: "You can't change this doctor's days off." };
  const { count } = await getDb().daysOff.deleteMany({ where: { id, doctorId } });
  if (count !== 1) return { ok: false, error: "These days off were already removed." };
  await audit({ action: "doctor.days_off_removed", actorId: user.id, actorRole: actorRole(user.id, doctorId), targetType: "user", targetId: doctorId, details: { daysOffId: id } });
  refresh(doctorId);
  return { ok: true };
}

/* ------------------------------------------------------------------ public profile */

export async function saveDoctorProfile(doctorId: string, input: DoctorProfileInput): Promise<Done> {
  const { user, doctor } = await managedDoctor(doctorId);
  if (!doctor) return { ok: false, error: "You can't change this profile." };
  const parsed = doctorProfileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const profile = await ensureProfile(doctor);
  const { education, ...rest } = parsed.data;
  await getDb().doctorProfile.update({ where: { userId: doctorId }, data: { ...rest, education: education.filter(Boolean) } });
  await audit({ action: "doctor.profile_updated", actorId: user.id, actorRole: actorRole(user.id, doctorId), targetType: "user", targetId: doctorId });
  refresh(doctorId, profile.slug);
  return { ok: true };
}

/** Shows the profile on the website (and opens booking), or hides it. */
export async function setProfilePublished(doctorId: string, published: boolean): Promise<Done> {
  const { user, doctor } = await managedDoctor(doctorId);
  if (!doctor) return { ok: false, error: "You can't change this profile." };
  const profile = await ensureProfile(doctor);
  if (published) {
    const missing = [
      !profile.title && "a job title",
      !profile.languages.length && "at least one language",
      !doctor.departments.length && "a department (an admin sets this)",
    ].filter(Boolean);
    if (missing.length) return { ok: false, error: `Before publishing, the profile needs ${missing.join(" and ")}.` };
    if (doctor.disabledAt) return { ok: false, error: "This account is switched off." };
  }
  await getDb().doctorProfile.update({ where: { userId: doctorId }, data: { published } });
  await audit({ action: published ? "doctor.profile_published" : "doctor.profile_hidden", actorId: user.id, actorRole: actorRole(user.id, doctorId), targetType: "user", targetId: doctorId });
  refresh(doctorId, profile.slug);
  const upcoming = published ? 0 : await getDb().appointment.count({ where: { doctorId, status: "booked", startsAt: { gt: new Date() } } });
  return { ok: true, warning: upcoming ? `Booked visits stay booked (${upcoming}). Patients can't book new ones.` : undefined };
}

/**
 * Saves a new profile photo. The server makes it again from the pixels (WebP, fixed size),
 * which also drops any hidden data in the file, such as camera details or GPS location.
 */
export async function uploadDoctorPhoto(doctorId: string, form: FormData): Promise<Done> {
  const { user, doctor } = await managedDoctor(doctorId);
  if (!doctor) return { ok: false, error: "You can't change this profile." };
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Please choose a photo." };
  if (!PHOTO_TYPES.includes(file.type)) return { ok: false, error: "Please use a JPEG, PNG or WebP photo." };
  if (file.size > PHOTO_UPLOAD_MAX_BYTES) return { ok: false, error: "This photo is too large. Please choose a smaller one." };

  let data: Buffer;
  try {
    data = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(PHOTO_WIDTH, PHOTO_HEIGHT, { fit: "cover", position: sharp.strategy.attention })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return { ok: false, error: "We could not read this photo. Please try another one." };
  }
  const profile = await ensureProfile(doctor);
  const bytes = new Uint8Array(data);
  await getDb().doctorPhoto.upsert({ where: { userId: doctorId }, create: { userId: doctorId, data: bytes }, update: { data: bytes } });
  await audit({ action: "doctor.photo_updated", actorId: user.id, actorRole: actorRole(user.id, doctorId), targetType: "user", targetId: doctorId });
  refresh(doctorId, profile.slug);
  return { ok: true };
}

export async function removeDoctorPhoto(doctorId: string): Promise<Done> {
  const { user, doctor } = await managedDoctor(doctorId);
  if (!doctor) return { ok: false, error: "You can't change this profile." };
  const { count } = await getDb().doctorPhoto.deleteMany({ where: { userId: doctorId } });
  if (count) await audit({ action: "doctor.photo_removed", actorId: user.id, actorRole: actorRole(user.id, doctorId), targetType: "user", targetId: doctorId });
  const profile = await ensureProfile(doctor);
  refresh(doctorId, profile.slug);
  return { ok: true };
}
