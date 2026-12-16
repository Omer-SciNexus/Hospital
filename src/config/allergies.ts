/**
 * Allergies and record alerts.
 *
 * Allergy groups are a short starting list. Each medicine in src/config/medicines.ts names the
 * groups it belongs to, so prescribing can warn. Before real use, a pharmacist should check both
 * lists. "Other" allergies are typed as free text; they are only checked against medicine names.
 */

export const ALLERGY_KINDS = { medicine: "Medicines", food: "Food", other: "Other" } as const;
export type AllergyKind = keyof typeof ALLERGY_KINDS;

export interface AllergyGroup {
  code: string;
  label: string;
  kind: AllergyKind;
}

export const ALLERGY_GROUPS: AllergyGroup[] = [
  { code: "penicillins", label: "Penicillins (e.g. amoxicillin)", kind: "medicine" },
  { code: "cephalosporins", label: "Cephalosporins", kind: "medicine" },
  { code: "macrolides", label: "Macrolides (e.g. clarithromycin)", kind: "medicine" },
  { code: "sulfonamide_antibiotics", label: "Sulfonamide antibiotics (e.g. co-trimoxazole)", kind: "medicine" },
  { code: "nsaids", label: "NSAIDs (e.g. ibuprofen, aspirin)", kind: "medicine" },
  { code: "paracetamol", label: "Paracetamol", kind: "medicine" },
  { code: "opioids", label: "Opioids (e.g. codeine, morphine)", kind: "medicine" },
  { code: "ace_inhibitors", label: "ACE inhibitors (e.g. ramipril)", kind: "medicine" },
  { code: "beta_blockers", label: "Beta blockers (e.g. bisoprolol)", kind: "medicine" },
  { code: "statins", label: "Statins (e.g. atorvastatin)", kind: "medicine" },
  { code: "ssris", label: "SSRIs (e.g. sertraline)", kind: "medicine" },
  { code: "corticosteroids", label: "Corticosteroids (e.g. prednisolone)", kind: "medicine" },
  { code: "contrast_media", label: "Iodine contrast media", kind: "medicine" },
  { code: "local_anaesthetics", label: "Local anaesthetics", kind: "medicine" },
  { code: "peanuts", label: "Peanuts", kind: "food" },
  { code: "tree_nuts", label: "Tree nuts", kind: "food" },
  { code: "eggs", label: "Eggs", kind: "food" },
  { code: "milk", label: "Milk", kind: "food" },
  { code: "fish", label: "Fish", kind: "food" },
  { code: "shellfish", label: "Shellfish", kind: "food" },
  { code: "wheat", label: "Wheat", kind: "food" },
  { code: "soy", label: "Soy", kind: "food" },
  { code: "latex", label: "Latex", kind: "other" },
  { code: "insect_stings", label: "Insect stings (bees, wasps)", kind: "other" },
  { code: "plasters", label: "Plasters and adhesives", kind: "other" },
];

export const allergyGroupsByCode: Record<string, AllergyGroup> = Object.fromEntries(ALLERGY_GROUPS.map((g) => [g.code, g]));
export const ALLERGY_GROUP_CODES = ALLERGY_GROUPS.map((g) => g.code) as [string, ...string[]];

export const ALLERGY_SEVERITIES = {
  severe: "Severe (for example breathing problems, collapse)",
  moderate: "Moderate",
  mild: "Mild (for example a rash)",
  unknown: "Not known",
} as const;
export type AllergySeverity = keyof typeof ALLERGY_SEVERITIES;
export const SEVERITY_SHORT: Record<AllergySeverity, string> = { severe: "Severe", moderate: "Moderate", mild: "Mild", unknown: "Severity not known" };

export const ALLERGY_STATUSES = {
  reported: "Reported by the patient, not checked yet",
  confirmed: "On the record",
  not_confirmed: "Not added to the record",
  removed: "Removed",
} as const;
export type AllergyStatus = keyof typeof ALLERGY_STATUSES;
/** Allergies that count: shown on the record and checked when prescribing. */
export const ACTIVE_ALLERGY_STATUSES: AllergyStatus[] = ["reported", "confirmed"];

export const ALLERGY_NAME_MAX = 80;
export const ALLERGY_REACTION_MAX = 120;
export const ALLERGY_REASON_MAX = 300;

/** Alerts shown at the top of the record. Doctors and nurses add and end them. */
export const ALERTS = {
  pregnant: "Pregnant",
  breastfeeding: "Breastfeeding",
  anticoagulants: "Takes blood thinners",
  kidney: "Reduced kidney function",
  implant: "Pacemaker or other implant",
  fall_risk: "Fall risk",
  interpreter: "Needs an interpreter",
  isolation: "Infection control: isolate",
} as const;
export type AlertCode = keyof typeof ALERTS;
export const ALERT_CODES = Object.keys(ALERTS) as [AlertCode, ...AlertCode[]];
export const ALERT_NOTE_MAX = 120;
