import "server-only";
import { randomInt } from "node:crypto";
import { HOSPITAL_TIME_ZONE } from "@/config/booking";
import { formatDay, formatTime } from "@/lib/booking/time";
import type { VisitInfo } from "../emails";

const REF_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

/** A short reference people can read out on the phone, for example "K7P2-QX4M". */
export function newVisitRef() {
  const pick = () => Array.from({ length: 4 }, () => REF_LETTERS[randomInt(REF_LETTERS.length)]).join("");
  return `${pick()}-${pick()}`;
}

/** "Wednesday 9 December 2026 at 09:30", in hospital time. */
export function visitWhen(startsAt: Date) {
  return `${formatDay(startsAt, HOSPITAL_TIME_ZONE)} at ${formatTime(startsAt, HOSPITAL_TIME_ZONE)}`;
}

export function visitInfo(visit: { startsAt: Date; ref: string }): VisitInfo {
  return { when: visitWhen(visit.startsAt), ref: visit.ref };
}

type DbError = { code?: string; meta?: { target?: unknown; driverAdapterError?: { cause?: { originalCode?: string; originalMessage?: string } } } };

/**
 * Which "no overlap" rule the database used to refuse a visit, or null for any other error.
 * The database is the last line against double booking when two people book at once.
 */
export function overlapRefused(error: unknown): "doctor" | "patient" | null {
  const cause = (error as DbError)?.meta?.driverAdapterError?.cause;
  if (cause?.originalCode !== "23P01") return null;
  return cause.originalMessage?.includes("appointments_patient_no_overlap") ? "patient" : "doctor";
}

/** True when a unique value (here: the visit reference) was already taken. */
export function uniqueTaken(error: unknown) {
  const e = error as DbError;
  return e?.code === "P2002" || e?.meta?.driverAdapterError?.cause?.originalCode === "23505";
}
