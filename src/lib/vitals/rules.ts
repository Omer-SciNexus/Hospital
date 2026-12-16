import { z } from "zod";
import { HOSPITAL_TIME_ZONE } from "@/config/booking";
import {
  CONSCIOUSNESS_CODES,
  REVIEW_BANDS,
  VITAL_LIMITS,
  VITALS_BACKDATE_HOURS,
  VITALS_NOTE_MAX,
  VITALS_REASON_MAX,
  type Consciousness,
  type NewsBand,
  type VitalField,
} from "@/config/vitals";
import { addDays, parseMinute, zonedParts, zonedTimeToUtc } from "@/lib/booking/time";

/* ------------------------------------------------------------------ NEWS2 */

export interface News2Input {
  respRate: number | null;
  spo2: number | null;
  onOxygen: boolean;
  systolic: number | null;
  pulse: number | null;
  consciousness: Consciousness | null;
  temperature: number | null;
}

export type News2Parts = Record<"respRate" | "spo2" | "oxygen" | "systolic" | "pulse" | "consciousness" | "temperature", number>;

/** NEWS2 points for one value (SpO2 scale 1). Also used to colour single values. */
export const pointsOf = {
  respRate: (rr: number) => (rr <= 8 ? 3 : rr <= 11 ? 1 : rr <= 20 ? 0 : rr <= 24 ? 2 : 3),
  spo2: (s: number) => (s <= 91 ? 3 : s <= 93 ? 2 : s <= 95 ? 1 : 0),
  oxygen: (on: boolean) => (on ? 2 : 0),
  systolic: (s: number) => (s <= 90 ? 3 : s <= 100 ? 2 : s <= 110 ? 1 : s <= 219 ? 0 : 3),
  pulse: (p: number) => (p <= 40 ? 3 : p <= 50 ? 1 : p <= 90 ? 0 : p <= 110 ? 1 : p <= 130 ? 2 : 3),
  consciousness: (c: Consciousness) => (c === "A" ? 0 : 3),
  temperature: (t: number) => (t <= 35 ? 3 : t <= 36 ? 1 : t <= 38 ? 0 : t <= 39 ? 1 : 2),
};

/** Points for each value (NEWS2, SpO2 scale 1). */
export function news2Parts(v: { [K in keyof News2Input]: NonNullable<News2Input[K]> }): News2Parts {
  return {
    respRate: pointsOf.respRate(v.respRate),
    spo2: pointsOf.spo2(v.spo2),
    oxygen: pointsOf.oxygen(v.onOxygen),
    systolic: pointsOf.systolic(v.systolic),
    pulse: pointsOf.pulse(v.pulse),
    consciousness: pointsOf.consciousness(v.consciousness),
    temperature: pointsOf.temperature(v.temperature),
  };
}

export function news2Band(score: number, anyThree: boolean): NewsBand {
  if (score >= 7) return "high";
  if (score >= 5) return "medium";
  return anyThree ? "low_medium" : "low";
}

/** The NEWS2 score, or null when a value it needs is missing (weight and pain do not count). */
export function news2(v: News2Input): { score: number; band: NewsBand; parts: News2Parts } | null {
  const { respRate, spo2, systolic, pulse, consciousness, temperature, onOxygen } = v;
  if (respRate == null || spo2 == null || systolic == null || pulse == null || consciousness == null || temperature == null) return null;
  const parts = news2Parts({ respRate, spo2, onOxygen, systolic, pulse, consciousness, temperature });
  const values = Object.values(parts);
  const score = values.reduce((a, b) => a + b, 0);
  return { score, band: news2Band(score, values.includes(3)), parts };
}

export const needsReview = (band: NewsBand | null) => band !== null && REVIEW_BANDS.includes(band);

/* ------------------------------------------------------------------ the form */

function measure(field: VitalField, decimals = 0) {
  const { min, max, label } = VITAL_LIMITS[field];
  const word = label.charAt(0).toLowerCase() + label.slice(1);
  return z
    .number(`Please type a number for ${word}`)
    .refine((n) => Number.isFinite(n), `Please type a number for ${word}`)
    .transform((n) => (decimals ? Math.round(n * 10 ** decimals) / 10 ** decimals : n))
    .refine((n) => decimals > 0 || Number.isInteger(n), `${label}: please type a whole number`)
    .refine((n) => n >= min && n <= max, `${label} must be between ${min} and ${max}. Please check the value`)
    .nullable()
    .default(null);
}

export const vitalsSchema = z
  .object({
    patientId: z.uuid(),
    respRate: measure("respRate"),
    spo2: measure("spo2"),
    onOxygen: z.boolean().default(false),
    systolic: measure("systolic"),
    diastolic: measure("diastolic"),
    pulse: measure("pulse"),
    consciousness: z.enum(CONSCIOUSNESS_CODES, "Choose how awake the patient is").nullable().default(null),
    temperature: measure("temperature", 1),
    weightKg: measure("weightKg", 1),
    painScore: measure("painScore"),
    note: z.string().trim().max(VITALS_NOTE_MAX, `The note can have up to ${VITALS_NOTE_MAX} characters`).default(""),
    /** Empty = now. Otherwise the hospital wall-clock time on `measuredDay`. */
    measuredDay: z.enum(["today", "yesterday"]).default("today"),
    measuredTime: z.string().trim().default(""),
  })
  .refine((v) => (v.systolic === null) === (v.diastolic === null), { message: "Please type both blood pressure numbers", path: ["diastolic"] })
  .refine((v) => v.systolic === null || v.diastolic === null || v.diastolic < v.systolic, {
    message: "The bottom blood pressure number must be lower than the top one",
    path: ["diastolic"],
  })
  .refine((v) => [v.respRate, v.spo2, v.systolic, v.pulse, v.consciousness, v.temperature, v.weightKg, v.painScore].some((x) => x !== null), {
    message: "Please type at least one value",
    path: ["respRate"],
  })
  .refine((v) => v.measuredTime === "" || parseMinute(v.measuredTime) !== null, { message: "Please type the time as HH:MM", path: ["measuredTime"] });
export type VitalsInput = z.input<typeof vitalsSchema>;
export type VitalsValues = z.output<typeof vitalsSchema>;

/**
 * When the set was measured. Empty time = now. Refuses times in the future and more than
 * VITALS_BACKDATE_HOURS ago. The time is hospital time, whatever the browser's time zone.
 */
export function measuredAt(day: "today" | "yesterday", time: string, now = new Date()): { ok: true; at: Date } | { ok: false; error: string } {
  if (time === "") return { ok: true, at: now };
  const minute = parseMinute(time);
  if (minute === null) return { ok: false, error: "Please type the time as HH:MM" };
  const today = zonedParts(now, HOSPITAL_TIME_ZONE).day;
  const at = zonedTimeToUtc(day === "today" ? today : addDays(today, -1), minute, HOSPITAL_TIME_ZONE);
  if (!at) return { ok: false, error: "This time does not exist (the clocks changed). Please check it" };
  if (at.getTime() > now.getTime() + 5 * 60_000) return { ok: false, error: "The time is in the future. Please check it" };
  if (at.getTime() < now.getTime() - VITALS_BACKDATE_HOURS * 3_600_000) return { ok: false, error: `You can add sets from the last ${VITALS_BACKDATE_HOURS} hours only` };
  return { ok: true, at };
}

export const errorSchema = z.object({
  vitalsId: z.uuid(),
  reason: z.string().trim().min(1, "Please write why this set is wrong").max(VITALS_REASON_MAX, `The reason can have up to ${VITALS_REASON_MAX} characters`),
});
export type ErrorInput = z.input<typeof errorSchema>;

export const reviewSchema = z.object({
  patientId: z.uuid(),
  note: z.string().trim().max(VITALS_REASON_MAX, `The note can have up to ${VITALS_REASON_MAX} characters`).default(""),
});
export type ReviewInput = z.input<typeof reviewSchema>;
