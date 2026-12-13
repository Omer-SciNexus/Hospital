"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { HOSPITAL_TIME_ZONE, MAX_UPCOMING_VISITS, PATIENT_CHANGE_HOURS, type CancelledBy } from "@/config/booking";
import { hasRole } from "@/config/roles";
import { bookingSchema, cancelSchema, type BookingInput } from "@/lib/booking/schemas";
import { isFreeStart, patientCanChange } from "@/lib/booking/slots";
import { zonedParts } from "@/lib/booking/time";
import { audit } from "../audit";
import { getDb } from "../db";
import { visitBooked, visitBookedForFamily, visitCancelled, visitMoved, type Email } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { familyUrl, myAccess } from "../family/family";
import { requireSession, type SignedIn } from "../session";
import { activeDoctor, loadSlotRules } from "./doctors";
import { newVisitRef, overlapRefused, uniqueTaken, visitInfo } from "./visits";

type Done = { ok: true } | { ok: false; error: string };
type Booked = { ok: true; ref: string; id: string } | { ok: false; error: string; taken?: boolean };

const HOUR_MS = 60 * 60 * 1000;
/** Bookings, moves and cancellations one account can make per hour. Stops scripts filling a diary. */
const CHANGES_PER_HOUR = 10;
const myVisitsUrl = () => `${serverEnv.NEXT_PUBLIC_SITE_URL}/dashboard/appointments`;
const bookUrl = () => `${serverEnv.NEXT_PUBLIC_SITE_URL}/doctors`;

/** Sends the email after the response, so a slow mail server never keeps the person waiting. */
function mailLater(to: string, email: Email) {
  after(() => sendEmail(to, email).catch(() => {}));
}

function refresh(slug?: string) {
  revalidatePath("/dashboard/appointments");
  revalidatePath("/dashboard/schedule");
  revalidatePath("/dashboard/visits");
  if (slug) revalidatePath(`/doctors/${slug}`);
}

async function tooManyChanges(userId: string) {
  const count = await getDb().auditEvent.count({
    where: { actorId: userId, action: { in: ["appointment.booked", "appointment.moved", "appointment.cancelled"] }, at: { gt: new Date(Date.now() - HOUR_MS) } },
  });
  return count >= CHANGES_PER_HOUR;
}

/* ------------------------------------------------------------------ patients */

/** Books a visit, or moves one (`moveId`) to the new time in one step. */
export async function bookVisit(input: BookingInput): Promise<Booked> {
  const { user } = await requireSession("/doctors");
  if (!hasRole(user.roles, "patient")) return { ok: false, error: "Staff accounts can't book visits. Please use a patient account." };
  if (!user.emailVerified) return { ok: false, error: "Please confirm your email address first." };
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const { doctorSlug, department, reason, moveId, forAccess } = parsed.data;
  const start = new Date(parsed.data.start);

  const db = getDb();
  if (await tooManyChanges(user.id)) return { ok: false, error: "You made many changes in a short time. Please try again in an hour, or call us." };
  const profile = await db.doctorProfile.findFirst({
    where: { slug: doctorSlug, published: true, user: activeDoctor },
    select: { userId: true, visitMinutes: true, user: { select: { departments: true } } },
  });
  if (!profile) return { ok: false, error: "This doctor is not taking online bookings right now." };
  if (!profile.user.departments.includes(department)) return { ok: false, error: "Please choose one of the doctor's departments." };

  // Booking for a family member: the visit belongs to their record (and their account, if they have one).
  const family = forAccess ? await myAccess(user.id, forAccess) : null;
  if (forAccess && (!family || family.level !== "act")) return { ok: false, error: "You can't book for this person. Their family access may have ended." };
  if (family && moveId) return { ok: false, error: "To change a family member's visit, cancel it and book a new time." };

  const now = new Date();
  const old = moveId
    ? await db.appointment.findFirst({ where: { id: moveId, userId: user.id, status: "booked" }, select: { id: true, ref: true, startsAt: true, doctorId: true, reason: true } })
    : null;
  if (moveId) {
    if (!old) return { ok: false, error: "We could not find that visit. It may have been cancelled." };
    if (!patientCanChange(old.startsAt, now)) return { ok: false, error: `Visits can be moved online until ${PATIENT_CHANGE_HOURS} hours before. Please call us.` };
  } else {
    const upcoming = await db.appointment.count({
      where: { ...(family ? { patientId: family.patientId } : { userId: user.id }), status: "booked", startsAt: { gt: now } },
    });
    if (upcoming >= MAX_UPCOMING_VISITS) return { ok: false, error: `${family ? "They" : "You"} can have up to ${MAX_UPCOMING_VISITS} upcoming visits. Please cancel one first, or call us.` };
  }

  const rules = await loadSlotRules(profile.userId, profile.visitMinutes, now, old?.doctorId === profile.userId ? old.id : undefined);
  if (!isFreeStart(rules, start)) return { ok: false, error: "That time is no longer free. Please choose another.", taken: true };

  const record = family ? { id: family.patientId } : await db.patient.findUnique({ where: { userId: user.id }, select: { id: true } });
  const endsAt = new Date(start.getTime() + profile.visitMinutes * 60_000);
  const owner = family ? family.patient.userId : user.id;
  if (family) {
    // The database stops two visits at once per account; a child without an account is checked here.
    const clash = await db.appointment.count({
      where: {
        OR: [{ patientId: family.patientId }, ...(owner ? [{ userId: owner }] : [])],
        status: { in: ["booked", "checked_in"] },
        startsAt: { lt: endsAt },
        endsAt: { gt: start },
      },
    });
    if (clash) return { ok: false, error: "They already have a visit at that time." };
  }

  for (let attempt = 0; ; attempt++) {
    const ref = newVisitRef();
    try {
      const created = await db.$transaction(async (tx) => {
        if (old) {
          const moved = await tx.appointment.updateMany({
            where: { id: old.id, status: "booked" },
            data: { status: "cancelled", cancelledAt: now, cancelledBy: "patient" satisfies CancelledBy, cancelledById: user.id },
          });
          if (moved.count !== 1) throw new Error("MOVE_GONE");
        }
        return tx.appointment.create({
          data: {
            ref,
            doctorId: profile.userId,
            userId: owner,
            patientId: record?.id ?? null,
            department,
            startsAt: start,
            endsAt,
            // A moved visit keeps the patient's note unless they wrote a new one.
            reason: reason || old?.reason || "",
            bookedById: user.id,
            movedFromId: old?.id ?? null,
          },
          select: { id: true, ref: true, startsAt: true },
        });
      });

      await audit({
        action: old ? "appointment.moved" : "appointment.booked",
        actorId: user.id,
        actorRole: family ? "family" : "patient",
        targetType: "appointment",
        targetId: created.id,
        details: { doctorId: profile.userId, department, ...(old ? { movedFromId: old.id } : {}), ...(family ? { accessId: family.id } : {}) },
      });
      if (family) {
        mailLater(user.email, visitBookedForFamily(user.name, visitInfo(created), familyUrl(`/${family.id}`)));
        const person = owner ? await db.user.findUnique({ where: { id: owner }, select: { name: true, email: true } }) : null;
        if (person) mailLater(person.email, visitBooked(person.name, visitInfo(created), PATIENT_CHANGE_HOURS, myVisitsUrl()));
        revalidatePath(`/dashboard/family/${family.id}`);
      } else {
        const email = old ? visitMoved(user.name, visitInfo(old), visitInfo(created), myVisitsUrl()) : visitBooked(user.name, visitInfo(created), PATIENT_CHANGE_HOURS, myVisitsUrl());
        mailLater(user.email, email);
      }
      refresh(doctorSlug);
      return { ok: true, ref: created.ref, id: created.id };
    } catch (error) {
      if (error instanceof Error && error.message === "MOVE_GONE") return { ok: false, error: "We could not find that visit. It may have been cancelled." };
      const overlap = overlapRefused(error);
      if (overlap === "doctor") return { ok: false, error: "Someone booked that time a moment ago. Please choose another.", taken: true };
      if (overlap === "patient") return { ok: false, error: family ? "They already have a visit at that time." : "You already have a visit at that time." };
      if (uniqueTaken(error) && attempt < 3) continue; // reference already used: make a new one
      throw error;
    }
  }
}

/** The patient cancels their own visit, up to PATIENT_CHANGE_HOURS before. */
export async function cancelMyVisit(id: string): Promise<Done> {
  const { user } = await requireSession("/dashboard/appointments");
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "We could not find that visit." };
  const db = getDb();
  const visit = await db.appointment.findFirst({ where: { id, userId: user.id, status: "booked" }, select: { id: true, ref: true, startsAt: true, doctorId: true } });
  if (!visit) return { ok: false, error: "We could not find that visit. It may already be cancelled." };
  if (!patientCanChange(visit.startsAt)) return { ok: false, error: `Visits can be cancelled online until ${PATIENT_CHANGE_HOURS} hours before. Please call us.` };
  if (await tooManyChanges(user.id)) return { ok: false, error: "You made many changes in a short time. Please try again in an hour, or call us." };

  const { count } = await db.appointment.updateMany({
    where: { id, status: "booked" },
    data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "patient" satisfies CancelledBy, cancelledById: user.id },
  });
  if (count !== 1) return { ok: false, error: "We could not find that visit. It may already be cancelled." };
  await audit({ action: "appointment.cancelled", actorId: user.id, actorRole: "patient", targetType: "appointment", targetId: id, details: { by: "patient" } });
  mailLater(user.email, visitCancelled(user.name, visitInfo(visit), null, bookUrl()));
  refresh();
  return { ok: true };
}

/* ------------------------------------------------------------------ staff */

/** The staff role someone acts in for this visit: its doctor, reception or an admin. */
function staffRoleFor(user: SignedIn["user"], visit: { doctorId: string }): "doctor" | "reception" | "admin" | null {
  if (hasRole(user.roles, "reception")) return "reception";
  if (hasRole(user.roles, "doctor") && visit.doctorId === user.id) return "doctor";
  if (hasRole(user.roles, "admin")) return "admin";
  return null;
}

async function findVisitForStaff(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  return getDb().appointment.findUnique({
    where: { id },
    select: { id: true, ref: true, startsAt: true, status: true, doctorId: true, user: { select: { name: true, email: true } } },
  });
}

/** Doctor (own visits), reception or admin cancels a visit. The patient gets the reason by email. */
export async function cancelVisitAsStaff(input: z.input<typeof cancelSchema>): Promise<Done> {
  const { user } = await requireSession("/dashboard");
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const reason = parsed.data.reason;
  if (reason.length < 3) return { ok: false, error: "Please give a short reason. The patient sees it in the email." };
  const visit = await findVisitForStaff(parsed.data.id);
  const role = visit && staffRoleFor(user, visit);
  if (!visit || !role) return { ok: false, error: "We could not find that visit." };
  if (visit.status !== "booked") return { ok: false, error: "Only booked visits can be cancelled." };

  const { count } = await getDb().appointment.updateMany({
    where: { id: visit.id, status: "booked" },
    data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: role satisfies CancelledBy, cancelledById: user.id, cancelReason: reason },
  });
  if (count !== 1) return { ok: false, error: "This visit was changed a moment ago. Please reload the page." };
  // The reason is free text from staff; the audit row keeps only who and when.
  await audit({ action: "appointment.cancelled", actorId: user.id, actorRole: role, targetType: "appointment", targetId: visit.id, details: { by: role } });
  if (visit.user) mailLater(visit.user.email, visitCancelled(visit.user.name, visitInfo(visit), { reason }, bookUrl()));
  refresh();
  return { ok: true };
}

/** Reception: the patient arrived. Only on the day of the visit. */
export async function checkInVisit(id: string): Promise<Done> {
  const { user } = await requireSession("/dashboard/visits");
  if (!hasRole(user.roles, "reception")) return { ok: false, error: "Only reception checks patients in." };
  const visit = await findVisitForStaff(id);
  if (!visit) return { ok: false, error: "We could not find that visit." };
  if (visit.status !== "booked") return { ok: false, error: "Only booked visits can be checked in." };
  const today = zonedParts(new Date(), HOSPITAL_TIME_ZONE).day;
  if (zonedParts(visit.startsAt, HOSPITAL_TIME_ZONE).day !== today) return { ok: false, error: "Patients can be checked in on the day of the visit only." };

  const { count } = await getDb().appointment.updateMany({ where: { id: visit.id, status: "booked" }, data: { status: "checked_in", checkedInAt: new Date(), checkedInById: user.id } });
  if (count !== 1) return { ok: false, error: "This visit was changed a moment ago. Please reload the page." };
  await audit({ action: "appointment.checked_in", actorId: user.id, actorRole: "reception", targetType: "appointment", targetId: visit.id });
  refresh();
  return { ok: true };
}

/** Reception or the visit's doctor: the patient did not come. Only after the start time. */
export async function markNoShow(id: string): Promise<Done> {
  const { user } = await requireSession("/dashboard");
  const visit = await findVisitForStaff(id);
  const role = visit && staffRoleFor(user, visit);
  if (!visit || !role || role === "admin") return { ok: false, error: "We could not find that visit." };
  if (visit.status !== "booked") return { ok: false, error: "Only booked visits can be marked." };
  if (visit.startsAt.getTime() > Date.now()) return { ok: false, error: "You can mark this after the visit's start time." };

  const { count } = await getDb().appointment.updateMany({ where: { id: visit.id, status: "booked" }, data: { status: "no_show" } });
  if (count !== 1) return { ok: false, error: "This visit was changed a moment ago. Please reload the page." };
  await audit({ action: "appointment.no_show", actorId: user.id, actorRole: role, targetType: "appointment", targetId: visit.id });
  refresh();
  return { ok: true };
}
