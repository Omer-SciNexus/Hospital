import { z } from "zod";
import {
  ACTIVE_ALLERGY_STATUSES,
  ALERT_CODES,
  ALERT_NOTE_MAX,
  ALLERGY_GROUP_CODES,
  ALLERGY_NAME_MAX,
  ALLERGY_REACTION_MAX,
  ALLERGY_REASON_MAX,
  allergyGroupsByCode,
  SEVERITY_SHORT,
  type AllergySeverity,
  type AllergyStatus,
} from "@/config/allergies";
import { medicinesByCode } from "@/config/medicines";

const SEVERITY = ["severe", "moderate", "mild", "unknown"] as const satisfies readonly AllergySeverity[];

/** One allergy: a group from the list, or another one typed in (then `group` is "other"). */
const allergyFields = {
  patientId: z.uuid(),
  group: z.union([z.enum(ALLERGY_GROUP_CODES), z.literal("other")], "Choose what the allergy is to"),
  otherName: z.string().trim().max(ALLERGY_NAME_MAX, `The name can have up to ${ALLERGY_NAME_MAX} characters`).default(""),
  reaction: z.string().trim().max(ALLERGY_REACTION_MAX, `The reaction can have up to ${ALLERGY_REACTION_MAX} characters`).default(""),
  severity: z.enum(SEVERITY, "Choose how bad the reaction is").default("unknown"),
};

export const allergySchema = z
  .object(allergyFields)
  .refine((v) => v.group !== "other" || v.otherName.length > 0, { message: "Please write what the allergy is to", path: ["otherName"] });
export type AllergyInput = z.input<typeof allergySchema>;

/** A doctor or nurse confirms a reported allergy, and may correct the reaction and severity. */
export const confirmSchema = z.object({
  allergyId: z.uuid(),
  reaction: allergyFields.reaction,
  severity: allergyFields.severity,
});
export type ConfirmInput = z.input<typeof confirmSchema>;

/** Not confirming a reported allergy, or removing one: the patient sees the reason. */
export const closeSchema = z.object({
  allergyId: z.uuid(),
  reason: z.string().trim().min(1, "Please give a short reason").max(ALLERGY_REASON_MAX, `The reason can have up to ${ALLERGY_REASON_MAX} characters`),
});
export type CloseInput = z.input<typeof closeSchema>;

export const alertSchema = z.object({
  patientId: z.uuid(),
  code: z.enum(ALERT_CODES, "Choose an alert"),
  note: z.string().trim().max(ALERT_NOTE_MAX, `The note can have up to ${ALERT_NOTE_MAX} characters`).default(""),
});
export type AlertInput = z.input<typeof alertSchema>;

export const endAlertSchema = z.object({
  alertId: z.uuid(),
  reason: z.string().trim().max(ALLERGY_REASON_MAX, `The reason can have up to ${ALLERGY_REASON_MAX} characters`).default(""),
});
export type EndAlertInput = z.input<typeof endAlertSchema>;

/** Why to prescribe (or approve a repeat) although the medicine matches an allergy. */
export const overrideText = z.string().trim().max(ALLERGY_REASON_MAX, `The reason can have up to ${ALLERGY_REASON_MAX} characters`).default("");

/* ------------------------------------------------------------------ the medicine check */

export interface CheckedAllergy {
  id: string;
  groupCode: string | null;
  otherName: string;
  status: string;
}

/** The name of an allergy as people read it. */
export function allergyLabel(a: { groupCode: string | null; otherName: string }) {
  return a.groupCode ? (allergyGroupsByCode[a.groupCode]?.label ?? a.groupCode) : a.otherName;
}

/** The first word of a medicine's name, in lower case: "Salbutamol inhaler" -> "salbutamol". */
const substance = (name: string) => name.trim().split(/\s+/)[0]!.toLowerCase();

/**
 * The allergies on the record (reported or confirmed) that this medicine may cause a reaction to:
 * a group the medicine belongs to, or a typed-in allergy that names the medicine.
 */
export function allergiesMatching<T extends CheckedAllergy>(medicineCode: string, allergies: T[]): T[] {
  const medicine = medicinesByCode[medicineCode];
  if (!medicine) return [];
  const name = substance(medicine.name);
  return allergies.filter((a) => {
    if (!ACTIVE_ALLERGY_STATUSES.includes(a.status as AllergyStatus)) return false;
    if (a.groupCode) return medicine.allergyGroups.includes(a.groupCode);
    return a.otherName.toLowerCase().includes(name);
  });
}

/** "Penicillins (e.g. amoxicillin), severe" - how an allergy reads in a warning. */
export function warningText(a: { label: string; severity: AllergySeverity; status: string }) {
  return `${a.label}, ${SEVERITY_SHORT[a.severity].toLowerCase()}${a.status === "reported" ? " (reported by the patient, not checked yet)" : ""}`;
}
