import { z } from "zod";
import { departmentsBySlug } from "@/config/departments";
import {
  BED_CLOSED_CODES,
  BED_LABEL_MAX,
  BEDS_PER_ADD,
  CANCEL_REASON_MAX,
  DESTINATION_CODES,
  HANDOVER_NOTE_MAX,
  SBAR_PART_MAX,
  STAY_REASON_MAX,
  WARD_NAME_MAX,
} from "@/config/stays";

const optionalId = z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null);
const text = (label: string, max: number) => z.string().trim().max(max, `${label} is too long (at most ${max} characters)`);

/* ------------------------------------------------------------------ wards and beds (admin) */

export const wardSchema = z.object({
  name: z.string().trim().min(1, "Give the ward a name").max(WARD_NAME_MAX, `The name is too long (at most ${WARD_NAME_MAX} characters)`),
  department: z.string().refine((slug) => !!departmentsBySlug[slug], "Choose a department"),
});
export type WardInput = z.input<typeof wardSchema>;

/**
 * Bed names typed by an admin: "1-12", "A1, A2, A3" or a mix. Ranges count up whole numbers,
 * with an optional letter in front ("B1-B4"). Returns the names in order, or an error.
 */
export function parseBedLabels(input: string): { ok: true; labels: string[] } | { ok: false; error: string } {
  const labels: string[] = [];
  for (const raw of input.split(/[,;\n]/)) {
    const part = raw.trim();
    if (!part) continue;
    const range = /^([A-Za-z]*)\s*(\d{1,3})\s*[-–]\s*\1?\s*(\d{1,3})$/.exec(part);
    if (range) {
      const [, prefix, from, to] = range;
      const start = Number(from);
      const end = Number(to);
      if (end < start) return { ok: false, error: `"${part}" counts down. Write the smaller number first.` };
      if (end - start + 1 > BEDS_PER_ADD) return { ok: false, error: `At most ${BEDS_PER_ADD} beds at a time.` };
      for (let n = start; n <= end; n++) labels.push(`${prefix.toUpperCase()}${n}`);
      continue;
    }
    if (part.length > BED_LABEL_MAX) return { ok: false, error: `"${part.slice(0, 30)}" is too long for a bed name (at most ${BED_LABEL_MAX} characters).` };
    labels.push(part);
  }
  if (labels.length === 0) return { ok: false, error: "Type at least one bed name, for example 1-12." };
  if (labels.length > BEDS_PER_ADD) return { ok: false, error: `At most ${BEDS_PER_ADD} beds at a time.` };
  const seen = new Set<string>();
  for (const label of labels) {
    const key = label.toLowerCase();
    if (seen.has(key)) return { ok: false, error: `Bed "${label}" is in the list twice.` };
    seen.add(key);
  }
  return { ok: true, labels };
}

export const addBedsSchema = z.object({ wardId: z.uuid(), labels: z.string().max(2000) });

export const bedStatusSchema = z
  .object({ bedId: z.uuid(), status: z.enum(["open", "closed", "removed"]), reason: z.union([z.enum(BED_CLOSED_CODES), z.literal("")]).default("") })
  .refine((v) => v.status !== "closed" || v.reason !== "", { message: "Say why the bed is closed", path: ["reason"] });
export type BedStatusInput = z.input<typeof bedStatusSchema>;

/* ------------------------------------------------------------------ stays */

export const admitSchema = z.object({
  patientId: z.uuid(),
  wardId: z.uuid("Choose a ward"),
  bedId: optionalId,
  reason: text("The reason", STAY_REASON_MAX).min(3, "Write why the patient is admitted"),
});
export type AdmitInput = z.input<typeof admitSchema>;

export const moveSchema = z.object({ stayId: z.uuid(), wardId: z.uuid("Choose a ward"), bedId: optionalId });
export type MoveInput = z.input<typeof moveSchema>;

export const dischargeSchema = z.object({
  stayId: z.uuid(),
  destination: z.enum(DESTINATION_CODES, "Choose where the patient goes"),
  endCare: z.boolean().default(false),
});
export type DischargeInput = z.input<typeof dischargeSchema>;

export const cancelStaySchema = z.object({ stayId: z.uuid(), reason: text("The reason", CANCEL_REASON_MAX).min(3, "Write why this admission was a mistake") });
export type CancelStayInput = z.input<typeof cancelStaySchema>;

/**
 * Who may move a patient where. Doctors and nurses of the ward give and change beds; moving a
 * patient to a ward of another department is a doctor's decision.
 */
export function moveAllowed(role: "doctor" | "nurse", fromDepartment: string, toDepartment: string) {
  return role === "doctor" || fromDepartment === toDepartment;
}

/* ------------------------------------------------------------------ handover */

export const sbarSchema = z
  .object({
    stayId: z.uuid(),
    situation: text("Situation", SBAR_PART_MAX),
    background: text("Background", SBAR_PART_MAX),
    assessment: text("Assessment", SBAR_PART_MAX),
    recommendation: text("Recommendation", SBAR_PART_MAX),
  })
  .refine((v) => !!(v.situation || v.background || v.assessment || v.recommendation), { message: "Write at least one part of the SBAR" });
export type SbarInput = z.input<typeof sbarSchema>;

export const giveHandoverSchema = z.object({
  wardId: z.uuid(),
  toId: z.string().trim().min(1, "Choose the nurse who takes over").max(64),
  note: text("The note", HANDOVER_NOTE_MAX).default(""),
});
export type GiveHandoverInput = z.input<typeof giveHandoverSchema>;

export const handoverIdSchema = z.uuid();
