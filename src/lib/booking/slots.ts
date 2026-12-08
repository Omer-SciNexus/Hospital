import { PATIENT_CHANGE_HOURS } from "@/config/booking";
import { addDays, minuteLabel, weekdayOf, zonedParts, zonedTimeToUtc } from "./time";

/** One block of weekly hours in hospital time. Weekday: 1 = Monday … 7 = Sunday. */
export interface HoursBlock {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

/** Whole days off, first and last day included (YYYY-MM-DD, hospital time). */
export interface DaysOff {
  firstDay: string;
  lastDay: string;
}

/** A time the doctor is already booked. */
export interface Busy {
  startsAt: Date;
  endsAt: Date;
}

export interface SlotRules {
  hours: HoursBlock[];
  visitMinutes: number;
  daysOff: DaysOff[];
  busy: Busy[];
  now: Date;
  timeZone: string;
  daysAhead: number;
  minNoticeMinutes: number;
}

export interface Slot {
  /** UTC instant, ISO format. */
  start: string;
  /** "09:30" in hospital time. */
  time: string;
}

export interface SlotDay {
  day: string;
  slots: Slot[];
}

function isDayOff(day: string, daysOff: DaysOff[]) {
  return daysOff.some((off) => off.firstDay <= day && day <= off.lastDay);
}

/** The first and last bookable day (hospital time). */
export function bookingWindow(rules: Pick<SlotRules, "now" | "timeZone" | "daysAhead">) {
  const first = zonedParts(rules.now, rules.timeZone).day;
  return { first, last: addDays(first, rules.daysAhead - 1) };
}

/** Free start times on one day, earliest first. */
export function slotsForDay(rules: SlotRules, day: string): Slot[] {
  const { first, last } = bookingWindow(rules);
  if (day < first || day > last || isDayOff(day, rules.daysOff)) return [];
  const weekday = weekdayOf(day);
  const earliest = rules.now.getTime() + rules.minNoticeMinutes * 60_000;
  const length = rules.visitMinutes * 60_000;

  const slots: Slot[] = [];
  const blocks = rules.hours.filter((b) => b.weekday === weekday).sort((a, b) => a.startMinute - b.startMinute);
  for (const block of blocks) {
    for (let minute = block.startMinute; minute + rules.visitMinutes <= block.endMinute; minute += rules.visitMinutes) {
      const start = zonedTimeToUtc(day, minute, rules.timeZone);
      if (!start) continue; // the hour skipped when clocks go forward
      const s = start.getTime();
      if (s < earliest) continue;
      if (rules.busy.some((b) => s < b.endsAt.getTime() && s + length > b.startsAt.getTime())) continue;
      slots.push({ start: start.toISOString(), time: minuteLabel(minute) });
    }
  }
  return slots;
}

/** Every day in the booking window with its free start times. */
export function buildSlots(rules: SlotRules): SlotDay[] {
  const { first } = bookingWindow(rules);
  return Array.from({ length: rules.daysAhead }, (_, i) => {
    const day = addDays(first, i);
    return { day, slots: slotsForDay(rules, day) };
  });
}

/** True when `start` is one of the free start times. The server checks this before booking. */
export function isFreeStart(rules: SlotRules, start: Date) {
  const day = zonedParts(start, rules.timeZone).day;
  return slotsForDay(rules, day).some((slot) => slot.start === start.toISOString());
}

/** Patients can cancel or move online until PATIENT_CHANGE_HOURS before the visit. */
export function patientCanChange(startsAt: Date, now = new Date()) {
  return startsAt.getTime() - now.getTime() >= PATIENT_CHANGE_HOURS * 60 * 60_000;
}

/** Blocks of hours that overlap on the same weekday, or null when none do. */
export function overlappingBlocks(blocks: HoursBlock[]) {
  const sorted = [...blocks].sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
  for (let i = 1; i < sorted.length; i++) {
    const [a, b] = [sorted[i - 1], sorted[i]];
    if (a.weekday === b.weekday && b.startMinute < a.endMinute) return [a, b] as const;
  }
  return null;
}
