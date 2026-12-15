/**
 * Lab tests that doctors and nurses can order, with the values the lab enters.
 *
 * The normal ranges are common adult ranges, for a start only. Every lab has its own
 * ranges (and some depend on sex or age): check them with the hospital lab before real use.
 * The range is copied into each result when the lab saves it, so changing it here never
 * changes old results.
 */

export interface LabAnalyte {
  code: string;
  name: string;
  unit: string;
  /** Normal range. A missing end means "no limit on that side". */
  low?: number;
  high?: number;
}

export interface LabTest {
  code: string;
  name: string;
  /** Short words for patients: what the test looks at. */
  about: string;
  analytes: LabAnalyte[];
}

export const LAB_TESTS: LabTest[] = [
  {
    code: "cbc",
    name: "Full blood count",
    about: "Red and white blood cells and platelets.",
    analytes: [
      { code: "hb", name: "Haemoglobin", unit: "g/dL", low: 12, high: 17 },
      { code: "wbc", name: "White blood cells", unit: "10⁹/L", low: 4, high: 11 },
      { code: "plt", name: "Platelets", unit: "10⁹/L", low: 150, high: 400 },
    ],
  },
  {
    code: "glucose",
    name: "Fasting glucose",
    about: "Blood sugar after not eating for 8 hours.",
    analytes: [{ code: "glu", name: "Glucose (fasting)", unit: "mmol/L", low: 3.9, high: 5.5 }],
  },
  {
    code: "hba1c",
    name: "HbA1c",
    about: "Average blood sugar over the last 2–3 months.",
    analytes: [{ code: "hba1c", name: "HbA1c", unit: "mmol/mol", low: 20, high: 42 }],
  },
  {
    code: "lipids",
    name: "Cholesterol",
    about: "Blood fats.",
    analytes: [
      { code: "chol", name: "Total cholesterol", unit: "mmol/L", high: 5 },
      { code: "ldl", name: "LDL cholesterol", unit: "mmol/L", high: 3 },
      { code: "hdl", name: "HDL cholesterol", unit: "mmol/L", low: 1 },
      { code: "tg", name: "Triglycerides", unit: "mmol/L", high: 1.7 },
    ],
  },
  {
    code: "kidney",
    name: "Kidney function",
    about: "How well the kidneys clean the blood.",
    analytes: [
      { code: "crea", name: "Creatinine", unit: "µmol/L", low: 60, high: 110 },
      { code: "urea", name: "Urea", unit: "mmol/L", low: 2.5, high: 7.8 },
    ],
  },
  {
    code: "electrolytes",
    name: "Sodium and potassium",
    about: "Salts in the blood.",
    analytes: [
      { code: "na", name: "Sodium", unit: "mmol/L", low: 135, high: 145 },
      { code: "k", name: "Potassium", unit: "mmol/L", low: 3.5, high: 5.1 },
    ],
  },
  {
    code: "liver",
    name: "Liver tests",
    about: "Enzymes that show stress on the liver.",
    analytes: [
      { code: "alt", name: "ALT", unit: "U/L", high: 45 },
      { code: "ast", name: "AST", unit: "U/L", high: 40 },
    ],
  },
  {
    code: "crp",
    name: "CRP",
    about: "A sign of inflammation or infection.",
    analytes: [{ code: "crp", name: "C-reactive protein", unit: "mg/L", high: 5 }],
  },
  {
    code: "tsh",
    name: "Thyroid (TSH)",
    about: "How the thyroid gland is working.",
    analytes: [{ code: "tsh", name: "TSH", unit: "mIU/L", low: 0.4, high: 4 }],
  },
];

export const labTestsByCode: Record<string, LabTest> = Object.fromEntries(LAB_TESTS.map((t) => [t.code, t]));
export const LAB_TEST_CODES = LAB_TESTS.map((t) => t.code) as [string, ...string[]];

/** Results the doctor did not release are shown to the patient after this many days (EU right of access). */
export const LAB_AUTO_RELEASE_DAYS = 7;
export const LAB_NOTE_MAX = 300;
export const LAB_COMMENT_MAX = 1000;
export const LAB_CANCEL_REASON_MAX = 300;
/** Lab values must be between these (a typo guard, not a medical rule). */
export const LAB_VALUE_MIN = 0;
export const LAB_VALUE_MAX = 100_000;

export const LAB_STATUSES = {
  ordered: "Waiting for the lab",
  resulted: "Result ready, not yet released",
  released: "Released",
  cancelled: "Cancelled",
} as const;
export type LabStatus = keyof typeof LAB_STATUSES;

export type LabFlag = "normal" | "low" | "high";
export const LAB_FLAG_LABELS: Record<LabFlag, string> = { normal: "Normal", low: "Low", high: "High" };
