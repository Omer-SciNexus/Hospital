/**
 * Family access: a patient lets another person's account see their record, and act for them
 * if they choose. Reception sets it up for children (and adults who can't do it themselves)
 * after checking ID and proof. A parent's access to a child's record ends at CHILD_ACCESS_UNTIL_AGE.
 */

export const FAMILY_LEVELS = {
  view: { label: "See only", description: "Can see visits, visit notes and messages." },
  act: { label: "See and act", description: "Can also book and cancel visits and send messages, always shown as done by them." },
} as const;
export type FamilyLevel = keyof typeof FAMILY_LEVELS;

export const FAMILY_RELATIONS = {
  parent: "Parent",
  guardian: "Legal guardian",
  partner: "Partner or spouse",
  child: "Adult child",
  carer: "Carer",
  other: "Other",
} as const;
export type FamilyRelation = keyof typeof FAMILY_RELATIONS;

/** What reception checked before giving access. */
export const FAMILY_PROOFS = {
  birth_certificate: "Birth certificate",
  guardianship: "Guardianship court order",
  power_of_attorney: "Power of attorney",
  patient_present: "Patient present and agreed",
  other: "Other official document",
} as const;
export type FamilyProof = keyof typeof FAMILY_PROOFS;

/** A parent's access to a child's record ends on this birthday (the GDPR default age of digital consent). */
export const CHILD_ACCESS_UNTIL_AGE = 16;
/** Patients can invite people online from this age. */
export const MIN_AGE_TO_INVITE = 16;

export const FAMILY_INVITE_DAYS = 7;
/** People with access (or a waiting invite) per record. */
export const MAX_FAMILY_PEOPLE = 5;
/** Invites one patient can send per day. */
export const FAMILY_INVITES_PER_DAY = 5;
