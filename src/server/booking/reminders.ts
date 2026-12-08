import "server-only";
import { REMINDER_HOURS } from "@/config/booking";
import { getDb } from "../db";
import { visitReminder } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { visitInfo } from "./visits";

const HOUR_MS = 60 * 60 * 1000;

/**
 * Emails a reminder about REMINDER_HOURS before each booked visit. Visits booked less than
 * that ahead get none (the booking email just went out). Each visit is claimed first, so
 * two servers never send the same reminder twice.
 */
export async function sendDueReminders(now = new Date()) {
  const db = getDb();
  const until = new Date(now.getTime() + REMINDER_HOURS * HOUR_MS);
  const due = await db.appointment.findMany({
    where: { status: "booked", reminderSentAt: null, startsAt: { gt: now, lte: until }, user: { isNot: null } },
    select: { id: true, ref: true, startsAt: true, createdAt: true, user: { select: { name: true, email: true } } },
    take: 500,
  });
  let sent = 0;
  for (const visit of due) {
    const claimed = await db.appointment.updateMany({ where: { id: visit.id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (claimed.count !== 1 || !visit.user) continue;
    if (visit.startsAt.getTime() - visit.createdAt.getTime() < REMINDER_HOURS * HOUR_MS) continue;
    try {
      await sendEmail(visit.user.email, visitReminder(visit.user.name, visitInfo(visit), `${serverEnv.NEXT_PUBLIC_SITE_URL}/dashboard/appointments`));
      sent += 1;
    } catch {
      // Not sent: allow the next run to try again.
      await db.appointment.updateMany({ where: { id: visit.id, reminderSentAt: now }, data: { reminderSentAt: null } });
    }
  }
  return sent;
}
