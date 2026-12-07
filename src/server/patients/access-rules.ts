import type { ClinicalRole } from "@/config/access";

export type PatientAccess =
  | { basis: "care_team" }
  | { basis: "department"; departments: string[] }
  | { basis: "emergency"; accessId: string; expiresAt: Date };

/**
 * The access rule itself, with no database, so it can be tested on its own.
 * Strongest reason first: care team, then department, then emergency access.
 */
export function decideAccess(input: {
  clinicalRole: ClinicalRole | null;
  inCareTeam: boolean;
  departments: string[];
  emergency: { id: string; expiresAt: Date } | null;
  now?: Date;
}): PatientAccess | null {
  if (!input.clinicalRole) return null;
  if (input.inCareTeam) return { basis: "care_team" };
  if (input.departments.length) return { basis: "department", departments: input.departments };
  const now = input.now ?? new Date();
  if (input.emergency && input.emergency.expiresAt > now) return { basis: "emergency", accessId: input.emergency.id, expiresAt: input.emergency.expiresAt };
  return null;
}
