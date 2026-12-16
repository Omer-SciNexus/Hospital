import { z } from "zod";
import { overrideText } from "@/lib/allergies/rules";
import { MEDICINE_CODES, RX_DOSE_MAX, RX_NOTE_MAX, RX_QUANTITY_MAX, RX_REASON_MAX, RX_REPEATS_MAX, type FillStatus } from "@/config/medicines";

const reasonText = (what: string) => z.string().trim().min(1, `Please give a short reason${what}`).max(RX_NOTE_MAX, `The reason can have up to ${RX_NOTE_MAX} characters`);

/** A doctor prescribes one medicine. */
export const prescribeSchema = z.object({
  patientId: z.uuid(),
  medicine: z.enum(MEDICINE_CODES, "Choose a medicine"),
  dose: z.string().trim().min(1, "Please write how to take it").max(RX_DOSE_MAX, `The dose can have up to ${RX_DOSE_MAX} characters`),
  quantity: z.coerce
    .number("Please enter the amount")
    .int("The amount is a whole number")
    .min(1, "The amount is at least 1")
    .max(RX_QUANTITY_MAX, `The amount is at most ${RX_QUANTITY_MAX}`),
  repeatsAllowed: z.coerce.number().int().min(0).max(RX_REPEATS_MAX, `Up to ${RX_REPEATS_MAX} repeats`).default(0),
  reason: z.string().trim().max(RX_REASON_MAX, `"What it is for" can have up to ${RX_REASON_MAX} characters`).default(""),
  pharmacyNote: z.string().trim().max(RX_NOTE_MAX, `The note can have up to ${RX_NOTE_MAX} characters`).default(""),
  department: z.string().trim().max(60).optional(),
  /** Why to prescribe although the medicine matches an allergy on the record. */
  allergyOverride: overrideText,
});
export type PrescribeInput = z.input<typeof prescribeSchema>;

export const stopSchema = z.object({ prescriptionId: z.uuid(), reason: reasonText(" for stopping") });
export type StopInput = z.input<typeof stopSchema>;

/** A doctor answers a repeat request. Saying no needs a reason, which the patient sees. */
export const decideSchema = z
  .object({ fillId: z.uuid(), approve: z.boolean(), reason: z.string().trim().max(RX_NOTE_MAX).default(""), allergyOverride: overrideText })
  .refine((v) => v.approve || v.reason.length > 0, { message: "Please tell the patient why", path: ["reason"] });
export type DecideInput = z.input<typeof decideSchema>;

/** The pharmacy hands the medicine out, or cannot (with a reason). */
export const handOutSchema = z
  .object({ fillId: z.uuid(), handedOut: z.boolean(), reason: z.string().trim().max(RX_NOTE_MAX).default("") })
  .refine((v) => v.handedOut || v.reason.length > 0, { message: "Please give a short reason", path: ["reason"] });
export type HandOutInput = z.input<typeof handOutSchema>;

/** Repeats that count against the allowance: asked for, waiting at the pharmacy, or handed out. */
const COUNTED: FillStatus[] = ["requested", "to_dispense", "dispensed"];
const OPEN: FillStatus[] = ["requested", "to_dispense"];

export function repeatsLeft(repeatsAllowed: number, fills: { kind: string; status: string }[]) {
  const used = fills.filter((f) => f.kind === "repeat" && COUNTED.includes(f.status as FillStatus)).length;
  return Math.max(0, repeatsAllowed - used);
}

/**
 * Whether the patient can ask for a repeat now, and if not, why (in their words).
 * The database checks the same rules again.
 */
export function repeatProblem(rx: { status: string; repeatsAllowed: number; fills: { kind: string; status: string }[] }): string | null {
  if (rx.status !== "active") return "This medicine was stopped.";
  if (rx.repeatsAllowed === 0) return "Your doctor did not allow repeats for this medicine.";
  if (rx.fills.some((f) => OPEN.includes(f.status as FillStatus))) return "A hand-out is already open for this medicine.";
  if (!rx.fills.some((f) => f.status === "dispensed")) return "You can ask for a repeat after the first hand-out.";
  if (repeatsLeft(rx.repeatsAllowed, rx.fills) === 0) return "No repeats left. Please book a visit.";
  return null;
}
