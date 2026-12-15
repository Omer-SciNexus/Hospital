import { z } from "zod";
import {
  LAB_CANCEL_REASON_MAX,
  LAB_COMMENT_MAX,
  LAB_NOTE_MAX,
  LAB_TEST_CODES,
  LAB_VALUE_MAX,
  LAB_VALUE_MIN,
  labTestsByCode,
  type LabAnalyte,
  type LabFlag,
} from "@/config/lab";

/** A doctor or nurse orders one or more tests. */
export const orderSchema = z.object({
  patientId: z.uuid(),
  tests: z
    .array(z.enum(LAB_TEST_CODES))
    .min(1, "Choose at least one test")
    .transform((codes) => [...new Set(codes)]),
  urgent: z.boolean().default(false),
  note: z.string().trim().max(LAB_NOTE_MAX, `The note for the lab can have up to ${LAB_NOTE_MAX} characters`).default(""),
  department: z.string().trim().max(60).optional(),
});
export type OrderInput = z.input<typeof orderSchema>;

/**
 * A lab value as typed: "5.4" or "5,4" (European comma). Empty means "not entered yet".
 * Returns the number, null for empty, or an error text.
 */
export function parseLabValue(raw: string): number | null | { error: string } {
  const text = raw.trim().replace(",", ".");
  if (!text) return null;
  if (!/^\d+(\.\d{1,4})?$/.test(text)) return { error: "Use a number, for example 5.4" };
  const value = Number(text);
  if (value < LAB_VALUE_MIN || value > LAB_VALUE_MAX) return { error: `Use a number between ${LAB_VALUE_MIN} and ${LAB_VALUE_MAX}` };
  return value;
}

/** The lab saves typed values (analyte code → text). `finish` sends them to the doctor. */
export const valuesSchema = z.object({
  orderId: z.uuid(),
  values: z.record(z.string().max(20), z.string().max(20)),
  finish: z.boolean().default(false),
});
export type ValuesInput = z.input<typeof valuesSchema>;

export const releaseSchema = z.object({
  orderId: z.uuid(),
  comment: z.string().trim().max(LAB_COMMENT_MAX, `The comment can have up to ${LAB_COMMENT_MAX} characters`).default(""),
});
export type ReleaseInput = z.input<typeof releaseSchema>;

export const cancelSchema = z.object({
  orderId: z.uuid(),
  reason: z.string().trim().min(1, "Please give a short reason").max(LAB_CANCEL_REASON_MAX, `The reason can have up to ${LAB_CANCEL_REASON_MAX} characters`),
});
export type CancelInput = z.input<typeof cancelSchema>;

/** High, low or normal, by the normal range. A value on the limit is normal. */
export function flagFor(value: number, low?: number | null, high?: number | null): LabFlag {
  if (low !== undefined && low !== null && value < low) return "low";
  if (high !== undefined && high !== null && value > high) return "high";
  return "normal";
}

/** The values the lab enters for these tests, in the order of src/config/lab.ts. */
export function analytesFor(testCodes: readonly string[]): (LabAnalyte & { testCode: string; testName: string })[] {
  return testCodes.flatMap((code) => {
    const test = labTestsByCode[code];
    return test ? test.analytes.map((a) => ({ ...a, testCode: code, testName: test.name })) : [];
  });
}

/** "3.9–5.5", "< 5", "> 1" or "" — how the normal range is shown. */
export function rangeText(low?: number | null, high?: number | null) {
  const has = (n?: number | null) => n !== undefined && n !== null;
  if (has(low) && has(high)) return `${low}–${high}`;
  if (has(high)) return `≤ ${high}`;
  if (has(low)) return `≥ ${low}`;
  return "";
}

export type ParsedValues = { ok: true; values: { analyte: ReturnType<typeof analytesFor>[number]; value: number }[]; missing: string[] } | { ok: false; error: string };

/**
 * Checks the typed values against the order's tests. Unknown codes are refused; empty boxes
 * are left out (and listed in `missing`).
 */
export function parseOrderValues(testCodes: readonly string[], typed: Record<string, string>): ParsedValues {
  const analytes = analytesFor(testCodes);
  const known = new Set(analytes.map((a) => a.code));
  const unknown = Object.keys(typed).find((code) => !known.has(code));
  if (unknown) return { ok: false, error: "This value does not belong to the order. Reload the page." };
  const values: { analyte: (typeof analytes)[number]; value: number }[] = [];
  const missing: string[] = [];
  for (const analyte of analytes) {
    const parsed = parseLabValue(typed[analyte.code] ?? "");
    if (parsed === null) missing.push(analyte.name);
    else if (typeof parsed === "object") return { ok: false, error: `${analyte.name}: ${parsed.error}` };
    else values.push({ analyte, value: parsed });
  }
  return { ok: true, values, missing };
}
