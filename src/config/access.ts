/** Who may open which patient record. See src/server/patients/access.ts. */

/** Roles that treat patients and can open their records. */
export const CLINICAL_ROLES = ["doctor", "nurse"] as const;
export type ClinicalRole = (typeof CLINICAL_ROLES)[number];

/** How long "break the glass" access lasts. A new reason is needed after that. */
export const BREAK_GLASS_HOURS = 4;

export const BREAK_GLASS_REASONS = {
  emergency: "Emergency care",
  covering: "Covering for a colleague",
  consult: "Asked for my opinion (consult)",
  other: "Other reason",
} as const;
export type BreakGlassReason = keyof typeof BREAK_GLASS_REASONS;

export const REVIEW_OUTCOMES = {
  justified: "Justified",
  not_justified: "Not justified",
} as const;
export type ReviewOutcome = keyof typeof REVIEW_OUTCOMES;

/** Why a staff member can see a patient, in the words shown on screen. */
export const ACCESS_BASIS_LABELS = {
  care_team: "You are in the care team",
  department: "Under the care of your department",
  emergency: "Emergency access",
} as const;
export type AccessBasis = keyof typeof ACCESS_BASIS_LABELS;

export function clinicalRoleOf(roles: readonly string[] | null | undefined): ClinicalRole | null {
  if (roles?.includes("doctor")) return "doctor";
  if (roles?.includes("nurse")) return "nurse";
  return null;
}
