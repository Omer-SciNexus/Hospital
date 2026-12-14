import { z } from "zod";
import { CHILD_ACCESS_UNTIL_AGE, FAMILY_LEVELS, FAMILY_PROOFS, FAMILY_RELATIONS, type FamilyLevel, type FamilyProof, type FamilyRelation } from "@/config/family";

const keys = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Please enter a valid email address"));
const relation = z.enum(keys(FAMILY_RELATIONS) as [FamilyRelation, ...FamilyRelation[]], "Choose how you are related");
const level = z.enum(keys(FAMILY_LEVELS) as [FamilyLevel, ...FamilyLevel[]], "Choose what they may do");

/** A patient invites someone online. */
export const inviteSchema = z.object({ email, relation, level });

/** Reception gives access after checking the family member's ID and the proof. */
export const receptionGrantSchema = z.object({
  patientId: z.uuid(),
  email,
  relation,
  level,
  proof: z.enum(keys(FAMILY_PROOFS) as [FamilyProof, ...FamilyProof[]], "Choose the proof you checked"),
  checked: z.literal(true, "Please confirm that you checked the ID and the proof"),
});

export type InviteInput = z.input<typeof inviteSchema>;
export type ReceptionGrantInput = z.input<typeof receptionGrantSchema>;

/** Age in whole years on `now`, from a birth date stored as a UTC date. */
export function ageOn(birthDate: Date, now = new Date()) {
  const years = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < birthDate.getUTCMonth() || (now.getUTCMonth() === birthDate.getUTCMonth() && now.getUTCDate() < birthDate.getUTCDate());
  return years - (beforeBirthday ? 1 : 0);
}

/** The day a child turns CHILD_ACCESS_UNTIL_AGE, as a UTC midnight. (A date that does not exist that year rolls on to the next day.) */
export function childAccessEnds(birthDate: Date) {
  return new Date(Date.UTC(birthDate.getUTCFullYear() + CHILD_ACCESS_UNTIL_AGE, birthDate.getUTCMonth(), birthDate.getUTCDate()));
}

export type AccessState = "invited" | "invite_expired" | "active" | "ended";

/** Where an access stands on `now`. A child's access ends by itself on `endsAt`. */
export function accessState(
  a: { acceptedAt: Date | null; inviteExpiresAt: Date | null; endsAt: Date | null; endedAt: Date | null },
  now = new Date(),
): AccessState {
  if (a.endedAt || (a.endsAt && a.endsAt <= now)) return "ended";
  if (a.acceptedAt) return "active";
  return a.inviteExpiresAt && a.inviteExpiresAt > now ? "invited" : "invite_expired";
}

/** Shows an email address partly, for lists: "jo***@example.com". */
export function maskEmail(address: string) {
  const [name, domain] = address.split("@");
  if (!domain) return "***";
  return `${name.slice(0, 2)}***@${domain}`;
}
