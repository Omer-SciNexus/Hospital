/**
 * Medicines doctors can prescribe online, with strength, form and a usual dose as a starting
 * point. The doctor always writes the dose instructions for the patient.
 *
 * This is a short starting list. Before real use, replace it with the hospital formulary
 * (the medicines the hospital pharmacy stocks), checked by a pharmacist. The name, strength
 * and form are copied into each prescription, so changing this list never changes old ones.
 */

export interface Medicine {
  code: string;
  /** Active substance (generic name). */
  name: string;
  strength: string;
  form: string;
  /** What one unit is called, for the amount: "tablets", "capsules", "inhalers". */
  unit: string;
  /** A usual adult dose, shown as a hint only. */
  usualDose: string;
  /** A usual amount for about one month. */
  usualQuantity: number;
  /** Allergy groups (src/config/allergies.ts) this medicine belongs to; prescribing warns on a match. */
  allergyGroups: string[];
}

export const MEDICINES: Medicine[] = [
  { code: "amlodipine-5", name: "Amlodipine", strength: "5 mg", form: "tablet", unit: "tablets", usualDose: "1 tablet once a day", usualQuantity: 30, allergyGroups: [] },
  { code: "ramipril-5", name: "Ramipril", strength: "5 mg", form: "capsule", unit: "capsules", usualDose: "1 capsule once a day", usualQuantity: 30, allergyGroups: ["ace_inhibitors"] },
  { code: "bisoprolol-5", name: "Bisoprolol", strength: "5 mg", form: "tablet", unit: "tablets", usualDose: "1 tablet once a day in the morning", usualQuantity: 30, allergyGroups: ["beta_blockers"] },
  { code: "atorvastatin-20", name: "Atorvastatin", strength: "20 mg", form: "tablet", unit: "tablets", usualDose: "1 tablet once a day in the evening", usualQuantity: 30, allergyGroups: ["statins"] },
  { code: "apixaban-5", name: "Apixaban", strength: "5 mg", form: "tablet", unit: "tablets", usualDose: "1 tablet twice a day", usualQuantity: 60, allergyGroups: [] },
  { code: "furosemide-40", name: "Furosemide", strength: "40 mg", form: "tablet", unit: "tablets", usualDose: "1 tablet in the morning", usualQuantity: 30, allergyGroups: [] },
  { code: "metformin-500", name: "Metformin", strength: "500 mg", form: "tablet", unit: "tablets", usualDose: "1 tablet twice a day with meals", usualQuantity: 60, allergyGroups: [] },
  { code: "levothyroxine-50", name: "Levothyroxine", strength: "50 µg", form: "tablet", unit: "tablets", usualDose: "1 tablet in the morning before breakfast", usualQuantity: 30, allergyGroups: [] },
  { code: "omeprazole-20", name: "Omeprazole", strength: "20 mg", form: "capsule", unit: "capsules", usualDose: "1 capsule once a day before breakfast", usualQuantity: 28, allergyGroups: [] },
  { code: "salbutamol-100", name: "Salbutamol inhaler", strength: "100 µg per puff", form: "inhaler", unit: "inhalers", usualDose: "1–2 puffs when needed, up to 4 times a day", usualQuantity: 1, allergyGroups: [] },
  { code: "sertraline-50", name: "Sertraline", strength: "50 mg", form: "tablet", unit: "tablets", usualDose: "1 tablet once a day", usualQuantity: 30, allergyGroups: ["ssris"] },
  { code: "prednisolone-5", name: "Prednisolone", strength: "5 mg", form: "tablet", unit: "tablets", usualDose: "As written by your doctor", usualQuantity: 30, allergyGroups: ["corticosteroids"] },
  { code: "amoxicillin-500", name: "Amoxicillin", strength: "500 mg", form: "capsule", unit: "capsules", usualDose: "1 capsule three times a day for 7 days", usualQuantity: 21, allergyGroups: ["penicillins"] },
  { code: "paracetamol-500", name: "Paracetamol", strength: "500 mg", form: "tablet", unit: "tablets", usualDose: "1–2 tablets up to 4 times a day, at least 4 hours apart", usualQuantity: 20, allergyGroups: ["paracetamol"] },
  { code: "ibuprofen-400", name: "Ibuprofen", strength: "400 mg", form: "tablet", unit: "tablets", usualDose: "1 tablet up to 3 times a day with food", usualQuantity: 20, allergyGroups: ["nsaids"] },
];

export const medicinesByCode: Record<string, Medicine> = Object.fromEntries(MEDICINES.map((m) => [m.code, m]));
export const MEDICINE_CODES = MEDICINES.map((m) => m.code) as [string, ...string[]];

export const RX_DOSE_MAX = 200;
export const RX_REASON_MAX = 120;
export const RX_NOTE_MAX = 300;
export const RX_QUANTITY_MAX = 500;
/** Most repeats a doctor can allow on one prescription. */
export const RX_REPEATS_MAX = 6;

export const RX_STATUSES = { active: "Active", stopped: "Stopped" } as const;
export type RxStatus = keyof typeof RX_STATUSES;

/** One hand-out at the pharmacy: the first one, or a repeat the patient asked for. */
export const FILL_STATUSES = {
  requested: "Repeat asked for, waiting for a doctor",
  to_dispense: "Ready for the pharmacy",
  dispensed: "Handed out",
  declined: "Repeat not approved",
  not_dispensed: "Not handed out by the pharmacy",
  cancelled: "Cancelled",
} as const;
export type FillStatus = keyof typeof FILL_STATUSES;
export const OPEN_FILL_STATUSES: FillStatus[] = ["requested", "to_dispense"];
