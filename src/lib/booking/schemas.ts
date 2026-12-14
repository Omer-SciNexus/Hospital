import { z } from "zod";
import {
  DAY_END_MINUTE,
  DAY_START_MINUTE,
  DOCTOR_LANGUAGES,
  HOURS_STEP_MINUTES,
  MAX_BLOCKS_PER_DAY,
  VISIT_LENGTHS,
  VISIT_REASON_MAX,
} from "@/config/booking";
import { overlappingBlocks } from "./slots";
import { isDay, minuteLabel } from "./time";

const weekdayNames = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const block = z.object({
  weekday: z.number().int().min(1).max(7),
  startMinute: z.number().int(),
  endMinute: z.number().int(),
});

/** Weekly hours plus the visit length, checked together (a block must fit one visit). */
export const scheduleSchema = z
  .object({
    visitMinutes: z.number().refine((v) => (VISIT_LENGTHS as readonly number[]).includes(v), "Please choose a visit length"),
    hours: z.array(block).max(7 * MAX_BLOCKS_PER_DAY),
  })
  .superRefine(({ visitMinutes, hours }, ctx) => {
    for (const b of hours) {
      const where = weekdayNames[b.weekday];
      if (b.startMinute < DAY_START_MINUTE || b.endMinute > DAY_END_MINUTE) {
        ctx.addIssue({ code: "custom", message: `${where}: hours must be between ${minuteLabel(DAY_START_MINUTE)} and ${minuteLabel(DAY_END_MINUTE)}` });
        return;
      }
      if (b.startMinute % HOURS_STEP_MINUTES || b.endMinute % HOURS_STEP_MINUTES) {
        ctx.addIssue({ code: "custom", message: `${where}: please use steps of ${HOURS_STEP_MINUTES} minutes` });
        return;
      }
      if (b.endMinute - b.startMinute < visitMinutes) {
        ctx.addIssue({ code: "custom", message: `${where}: ${minuteLabel(b.startMinute)}–${minuteLabel(b.endMinute)} is shorter than one visit` });
        return;
      }
    }
    for (let day = 1; day <= 7; day++) {
      if (hours.filter((b) => b.weekday === day).length > MAX_BLOCKS_PER_DAY) {
        ctx.addIssue({ code: "custom", message: `${weekdayNames[day]}: at most ${MAX_BLOCKS_PER_DAY} blocks of hours` });
        return;
      }
    }
    const overlap = overlappingBlocks(hours);
    if (overlap) ctx.addIssue({ code: "custom", message: `${weekdayNames[overlap[0].weekday]}: two blocks of hours overlap` });
  });

export type ScheduleInput = z.infer<typeof scheduleSchema>;

const day = (label: string) => z.string().refine(isDay, `Please enter the ${label}`);

export const daysOffSchema = z
  .object({ firstDay: day("first day"), lastDay: day("last day"), note: z.string().trim().max(80, "Please keep the note short").optional().default("") })
  .refine((v) => v.firstDay <= v.lastDay, { message: "The last day must be on or after the first day", path: ["lastDay"] });

export type DaysOffInput = z.input<typeof daysOffSchema>;

const line = (max: number) => z.string().trim().max(max, `Please keep this under ${max} characters`);

export const doctorProfileSchema = z.object({
  displayName: line(80).min(3, "Please enter the name patients see"),
  title: line(100).min(3, "Please enter a job title, for example Consultant cardiologist"),
  bio: line(1200),
  languages: z
    .array(z.enum(DOCTOR_LANGUAGES))
    .min(1, "Please choose at least one language")
    .max(DOCTOR_LANGUAGES.length),
  /** One qualification per line. */
  education: z.array(line(160)).max(8, "Please list at most 8 qualifications"),
});

export type DoctorProfileInput = z.input<typeof doctorProfileSchema>;
export type DoctorProfileValues = z.output<typeof doctorProfileSchema>;

export const bookingSchema = z.object({
  doctorSlug: z.string().min(1).max(100),
  department: z.string().min(1).max(60),
  start: z.iso.datetime(),
  reason: z.string().trim().max(VISIT_REASON_MAX, `Please keep the reason under ${VISIT_REASON_MAX} characters`).optional().default(""),
  /** Moving an existing visit instead of booking a new one. */
  moveId: z.uuid().optional(),
  /** Booking for a family member: the family access id (needs "see and act"). */
  forAccess: z.uuid().optional(),
});

export type BookingInput = z.input<typeof bookingSchema>;

export const cancelSchema = z.object({
  id: z.uuid(),
  /** Staff only. Patients don't need to give a reason. */
  reason: z.string().trim().max(200).optional().default(""),
});

/**
 * Turns a name into a web address part: "Dr. Anna Müller" → "anna-muller".
 * Titles like Dr and Prof are left out.
 */
export function slugify(name: string) {
  const plain = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[ßæœłøđþ]/g, (c) => ({ ß: "ss", æ: "ae", œ: "oe", ł: "l", ø: "o", đ: "d", þ: "th" })[c]!)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w && !["dr", "prof", "med", "mr", "mrs", "ms"].includes(w))
    .join("-");
  return plain.slice(0, 60).replace(/-+$/, "") || "doctor";
}
