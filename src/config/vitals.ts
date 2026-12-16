/**
 * Vital signs and the NEWS2 early warning score (Royal College of Physicians, 2017).
 *
 * The score uses SpO2 scale 1 only. Scale 2 (a lower oxygen target for some lung patients,
 * set by a doctor) is not built yet. Before real use, the ward team should check these
 * limits and the review rule against the hospital's own escalation policy.
 */

/** Values outside these limits are refused as typing mistakes. */
export const VITAL_LIMITS = {
  respRate: { min: 1, max: 80, label: "Breathing rate", unit: "/min" },
  spo2: { min: 50, max: 100, label: "Oxygen saturation (SpO2)", unit: "%" },
  systolic: { min: 40, max: 300, label: "Blood pressure, top number", unit: "mmHg" },
  diastolic: { min: 10, max: 200, label: "Blood pressure, bottom number", unit: "mmHg" },
  pulse: { min: 20, max: 300, label: "Pulse", unit: "/min" },
  temperature: { min: 25, max: 45, label: "Temperature", unit: "°C" },
  weightKg: { min: 0.3, max: 500, label: "Weight", unit: "kg" },
  painScore: { min: 0, max: 10, label: "Pain", unit: "/10" },
} as const;
export type VitalField = keyof typeof VITAL_LIMITS;

/** ACVPU: how awake the patient is. Anything but "Alert" scores 3. */
export const CONSCIOUSNESS = {
  A: "Alert",
  C: "New confusion",
  V: "Responds to voice",
  P: "Responds to pain",
  U: "Unresponsive",
} as const;
export type Consciousness = keyof typeof CONSCIOUSNESS;
export const CONSCIOUSNESS_CODES = Object.keys(CONSCIOUSNESS) as [Consciousness, ...Consciousness[]];

export const NEWS_BANDS = {
  low: { label: "Low", short: "Low", action: "Keep checking as planned." },
  low_medium: { label: "Low-medium (one value scores 3)", short: "Low-medium", action: "A doctor should see the patient soon." },
  medium: { label: "Medium", short: "Medium", action: "A doctor should see the patient urgently." },
  high: { label: "High", short: "High", action: "Emergency: call the doctor or the emergency team now." },
} as const;
export type NewsBand = keyof typeof NEWS_BANDS;
/** These bands put the patient on the "needs review" list until a doctor marks the set as seen. */
export const REVIEW_BANDS: NewsBand[] = ["low_medium", "medium", "high"];

/** Measured earlier and typed in later (for example from a paper chart): at most this many hours ago. */
export const VITALS_BACKDATE_HOURS = 24;
export const VITALS_NOTE_MAX = 200;
export const VITALS_REASON_MAX = 300;
/** Sets shown on the record and in the charts. */
export const VITALS_SHOWN = 60;
