/** Rules for linking an online account to a hospital record with a code from reception. */

/** How long a code from reception works. */
export const LINK_CODE_HOURS = 72;
/** Wrong birth dates typed with one code before the code stops working. */
export const LINK_CODE_MAX_TRIES = 5;
/** Wrong tries one account may make in 24 hours, with any code. */
export const LINK_ACCOUNT_MAX_FAILS_PER_DAY = 5;

/** ID documents reception may accept. Only the type is saved, never the document number. */
export const ID_DOCUMENTS = {
  passport: "Passport",
  national_id: "National ID card",
  residence_permit: "Residence permit",
  driving_licence: "Driving licence",
} as const;

export type IdDocument = keyof typeof ID_DOCUMENTS;
