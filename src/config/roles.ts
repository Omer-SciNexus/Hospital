/** Roles stored on an account. One person can have several (for example doctor + admin). */
export const STAFF_ROLES = ["doctor", "nurse", "admin", "pharmacist", "lab", "billing", "reception"] as const;
export const ALL_ROLES = ["patient", ...STAFF_ROLES] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];
export type AccountRole = (typeof ALL_ROLES)[number];

export const roleLabels: Record<AccountRole, string> = {
  patient: "Patient",
  doctor: "Doctor",
  nurse: "Nurse",
  admin: "Admin",
  pharmacist: "Pharmacist",
  lab: "Lab",
  billing: "Billing / Insurance",
  reception: "Reception",
};

export function isStaff(roles: readonly string[] | null | undefined) {
  return !!roles?.some((r) => (STAFF_ROLES as readonly string[]).includes(r));
}

export function hasRole(roles: readonly string[] | null | undefined, role: AccountRole) {
  return !!roles?.includes(role);
}

/** Longest a staff session can last: one long shift. */
export const STAFF_SESSION_HOURS = 12;
/** Staff are signed out after this long without using the app (shared ward computers). */
export const STAFF_IDLE_MINUTES = 10;
/** How long a staff invite link works. */
export const STAFF_INVITE_DAYS = 7;
