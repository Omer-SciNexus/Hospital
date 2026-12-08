/**
 * Time-zone helpers without a library. A "day" is a calendar date in the hospital's
 * time zone written as YYYY-MM-DD; a "minute" is minutes after midnight on that day.
 * Instants (Date) are always UTC.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

function wallClock(date: Date, timeZone: string) {
  const p: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(date)) if (part.type !== "literal") p[part.type] = Number(part.value);
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** How far the time zone is ahead of UTC at this instant, in minutes. */
function offsetMinutes(date: Date, timeZone: string) {
  const w = wallClock(date, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The day and minute an instant falls on in the time zone. Weekday: 1 = Monday … 7 = Sunday. */
export function zonedParts(date: Date, timeZone: string) {
  const w = wallClock(date, timeZone);
  const day = `${w.year}-${pad(w.month)}-${pad(w.day)}`;
  return { day, minute: w.hour * 60 + w.minute, weekday: weekdayOf(day) };
}

/**
 * The instant of `minute` on `day` in the time zone. Returns null for a wall time that
 * does not exist (the hour skipped when clocks go forward).
 */
export function zonedTimeToUtc(day: string, minute: number, timeZone: string): Date | null {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minute);
  const first = offsetMinutes(new Date(guess), timeZone);
  let result = guess - first * 60_000;
  const second = offsetMinutes(new Date(result), timeZone);
  if (second !== first) result = guess - second * 60_000;
  const check = zonedParts(new Date(result), timeZone);
  return check.day === day && check.minute === minute ? new Date(result) : null;
}

/** 1 = Monday … 7 = Sunday. */
export function weekdayOf(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return ((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1;
}

export function addDays(day: string, days: number) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;
}

/** "09:30" */
export function minuteLabel(minute: number) {
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

/** "09:30" → 570, or null when not a time. */
export function parseMinute(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** "Wednesday 9 December 2026" */
export function formatDay(date: Date, timeZone: string, style: "long" | "short" = "long") {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: style === "long" ? "long" : "short",
    day: "numeric",
    month: style === "long" ? "long" : "short",
    year: style === "long" ? "numeric" : undefined,
  }).format(date);
}

/** "09:30" in the time zone. */
export function formatTime(date: Date, timeZone: string) {
  return minuteLabel(zonedParts(date, timeZone).minute);
}

/** A YYYY-MM-DD day as "Wed 9 Dec" (the day itself, no time zone shift). */
export function formatDayKey(day: string, style: "long" | "short" = "short") {
  const [y, m, d] = day.split("-").map(Number);
  return formatDay(new Date(Date.UTC(y, m - 1, d, 12)), "UTC", style);
}
