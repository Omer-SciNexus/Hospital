import "server-only";
import { HOSPITAL_TIME_ZONE } from "@/config/booking";
import { departmentsBySlug } from "@/config/departments";
import { formatDay } from "@/lib/booking/time";

export const departmentName = (slug: string) => departmentsBySlug[slug]?.name ?? slug;

export const person = { select: { name: true, doctorProfile: { select: { displayName: true } } } } as const;
export type Person = { name: string; doctorProfile: { displayName: string } | null } | null;
export const nameOf = (p: Person) => (p ? (p.doctorProfile?.displayName ?? p.name) : "a former staff member");

/** "Wed 16 Dec 2026" in hospital time. */
export const shortDay = (d: Date) => `${formatDay(d, HOSPITAL_TIME_ZONE, "short")} ${new Intl.DateTimeFormat("en-GB", { timeZone: HOSPITAL_TIME_ZONE, year: "numeric" }).format(d)}`;

/** Bed names in the order people expect: 2 before 10, A2 before A10. */
export const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "en", { numeric: true, sensitivity: "base" });

export const patientSelect = { select: { id: true, mrn: true, givenName: true, familyName: true, birthDate: true } } as const;

/**
 * Why the database refused a write, from the names of its rules (see the hospital_stays
 * migration). Null when it is some other error.
 */
export type DbRefusal =
  | "ALREADY_ADMITTED"
  | "BED_TAKEN"
  | "WARD_CLOSED"
  | "BED_CLOSED"
  | "WARD_IN_USE"
  | "BED_IN_USE"
  | "HANDOVER_OPEN"
  | "TAKEN";

const RULES: [string, DbRefusal][] = [
  ["hospital_stays_one_open_per_patient", "ALREADY_ADMITTED"],
  ["hospital_stays_one_patient_per_bed", "BED_TAKEN"],
  ["This ward is closed", "WARD_CLOSED"],
  ["This bed is not open", "BED_CLOSED"],
  ["A ward with patients cannot be closed", "WARD_IN_USE"],
  ["A bed with a patient cannot be closed", "BED_IN_USE"],
  ["handovers_one_open_per_nurse", "HANDOVER_OPEN"],
];

export function dbRefusal(error: unknown): DbRefusal | null {
  const e = error as { code?: string; message?: string; meta?: unknown };
  let text = String(e?.message ?? "");
  try {
    text += JSON.stringify(e?.meta ?? {});
  } catch {
    // ignore
  }
  for (const [needle, refusal] of RULES) if (text.includes(needle)) return refusal;
  if (e?.code === "P2002" || text.includes('"originalCode":"23505"')) return "TAKEN";
  return null;
}
