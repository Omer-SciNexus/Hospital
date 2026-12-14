/**
 * Secure messages between a patient and a department. Text only.
 * Every doctor and nurse of the department can read and answer.
 */

export const SUBJECT_MAX = 120;
export const MESSAGE_MAX = 4000;

/** A patient can write to departments that care for them now, or that they had a visit with in this many days. */
export const MESSAGE_VISIT_DAYS = 365;

/** Limits per patient account, so a script cannot flood a department. */
export const PATIENT_MESSAGES_PER_HOUR = 20;
export const PATIENT_CONVERSATIONS_PER_DAY = 5;

/** Shown wherever patients write. The hospital decides the real promise. */
export const REPLY_PROMISE = "We usually answer within 2 working days. Messages are not for emergencies.";

export type MessageRole = "patient" | "family" | "doctor" | "nurse";

/** Roles on the patient's side of a conversation. Their message means it waits for an answer. */
export const PATIENT_SIDE: readonly string[] = ["patient", "family"];
