/**
 * Booking rules. Times are stored in UTC and shown in the hospital's time zone.
 * Change a rule here only; the server and the screens both read it.
 */

/** All booking times are shown and planned in this time zone (IANA name). */
export const HOSPITAL_TIME_ZONE = "Europe/Berlin";

/** How far ahead patients can book. */
export const BOOKING_DAYS_AHEAD = 60;
/** The earliest a visit can start after booking, so the doctor can see it coming. */
export const BOOKING_MIN_NOTICE_HOURS = 2;
/** Patients can cancel or move online until this long before the visit. After that they phone. */
export const PATIENT_CHANGE_HOURS = 48;
/** Most upcoming visits one patient account can hold at once. */
export const MAX_UPCOMING_VISITS = 4;
/** The reminder email goes out about this long before the visit. */
export const REMINDER_HOURS = 24;

/** Visit lengths a doctor can choose, in minutes. */
export const VISIT_LENGTHS = [15, 20, 30, 45, 60] as const;
export const DEFAULT_VISIT_MINUTES = 30;

/** Working hours can be set between these times (minutes after midnight). */
export const DAY_START_MINUTE = 6 * 60;
export const DAY_END_MINUTE = 22 * 60;
/** Hours are set in steps of this many minutes. */
export const HOURS_STEP_MINUTES = 15;
/** Most blocks of hours on one weekday (for example morning and afternoon). */
export const MAX_BLOCKS_PER_DAY = 3;

/** Longest optional "reason for the visit" a patient can type. */
export const VISIT_REASON_MAX = 200;

export const WEEKDAYS = [
  { day: 1, label: "Monday", short: "Mon" },
  { day: 2, label: "Tuesday", short: "Tue" },
  { day: 3, label: "Wednesday", short: "Wed" },
  { day: 4, label: "Thursday", short: "Thu" },
  { day: 5, label: "Friday", short: "Fri" },
  { day: 6, label: "Saturday", short: "Sat" },
  { day: 7, label: "Sunday", short: "Sun" },
] as const;

export const APPOINTMENT_STATUSES = ["booked", "checked_in", "no_show", "cancelled"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const appointmentStatusLabels: Record<AppointmentStatus, string> = {
  booked: "Booked",
  checked_in: "Checked in",
  no_show: "Did not come",
  cancelled: "Cancelled",
};

/** Who cancelled a visit. */
export const CANCELLED_BY = ["patient", "family", "doctor", "reception", "admin", "account_deleted"] as const;
export type CancelledBy = (typeof CANCELLED_BY)[number];

/** Languages a doctor can list on the public profile. */
export const DOCTOR_LANGUAGES = [
  "English",
  "German",
  "French",
  "Spanish",
  "Italian",
  "Dutch",
  "Polish",
  "Portuguese",
  "Romanian",
  "Swedish",
  "Greek",
  "Czech",
  "Hungarian",
  "Arabic",
  "Turkish",
  "Ukrainian",
  "Russian",
] as const;

/** Public profile photo: largest upload and the size it is stored at. */
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_WIDTH = 800;
export const PHOTO_HEIGHT = 1000;
