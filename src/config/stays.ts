/**
 * Hospital stays: wards, beds, admission and discharge, and the nurses' SBAR handover.
 * Wards and beds are set up by an admin on /dashboard/wards.
 */

export const WARD_NAME_MAX = 60;
export const BED_LABEL_MAX = 20;
/** Beds an admin can add in one go ("1-24"). */
export const BEDS_PER_ADD = 60;
export const STAY_REASON_MAX = 300;
export const CANCEL_REASON_MAX = 300;
export const SBAR_PART_MAX = 600;
export const HANDOVER_NOTE_MAX = 300;
/** Opening the handover page shows every patient's SBAR: logged once per patient per this many minutes. */
export const HANDOVER_VIEW_LOG_MINUTES = 30;
/** Past handovers shown on the handover page. */
export const HANDOVERS_SHOWN = 10;

export const BED_CLOSED_REASONS = {
  cleaning: "Cleaning",
  repair: "Repair",
  infection: "Infection control",
  other: "Other reason",
} as const;
export type BedClosedReason = keyof typeof BED_CLOSED_REASONS;
export const BED_CLOSED_CODES = Object.keys(BED_CLOSED_REASONS) as [BedClosedReason, ...BedClosedReason[]];

export const DESTINATIONS = {
  home: "Home",
  other_hospital: "Another hospital",
  care_home: "Care home or nursing home",
  other: "Somewhere else",
} as const;
export type Destination = keyof typeof DESTINATIONS;
export const DESTINATION_CODES = Object.keys(DESTINATIONS) as [Destination, ...Destination[]];

/** SBAR: the order nurses hand over in. */
export const SBAR_PARTS = [
  { key: "situation", letter: "S", label: "Situation", hint: "What is happening now, and why the patient is here." },
  { key: "background", letter: "B", label: "Background", hint: "History, allergies, important events this stay." },
  { key: "assessment", letter: "A", label: "Assessment", hint: "How the patient is: observations, pain, mobility, worries." },
  { key: "recommendation", letter: "R", label: "Recommendation", hint: "What the next shift must do or watch." },
] as const;
export type SbarKey = (typeof SBAR_PARTS)[number]["key"];
