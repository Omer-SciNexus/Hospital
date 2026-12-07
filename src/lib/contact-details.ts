import { z } from "zod";
import { PROFILE_LANGUAGES, type ProfileLanguage } from "@/config/profile";

/** Trimmed text; an empty field means "not given". */
const text = (max: number, message: string) => z.string().trim().max(max, message);

/** Digits with spaces, dashes, brackets and an optional leading +. At least 6 digits. */
const phone = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\+?[\d\s()./-]{6,24}$/.test(v) && (v.match(/\d/g)?.length ?? 0) >= 6), `Please enter a valid ${label}, for example +49 30 1234567`);

/** "My profile" form. Used by the form in the browser and checked again on the server. */
export const contactDetailsSchema = z
  .object({
    phone: phone("phone number"),
    addressLine1: text(120, "Please use a shorter address"),
    addressLine2: text(120, "Please use a shorter address"),
    postalCode: text(16, "Please check the postal code"),
    city: text(80, "Please use a shorter city name"),
    country: text(60, "Please use a shorter country name"),
    language: z.union([z.literal(""), z.enum(Object.keys(PROFILE_LANGUAGES) as [ProfileLanguage, ...ProfileLanguage[]])], "Please choose a language"),
    emergencyName: text(120, "Please use a shorter name"),
    emergencyRelation: text(60, "Please keep it short, for example “Sister”"),
    emergencyPhone: phone("phone number"),
  })
  .superRefine((v, ctx) => {
    // An address is all or nothing, so letters can reach the patient.
    const address = [v.addressLine1, v.postalCode, v.city, v.country];
    if (address.some(Boolean) || v.addressLine2) {
      if (!v.addressLine1) ctx.addIssue({ code: "custom", path: ["addressLine1"], message: "Please enter the street and number" });
      if (!v.postalCode) ctx.addIssue({ code: "custom", path: ["postalCode"], message: "Please enter the postal code" });
      if (!v.city) ctx.addIssue({ code: "custom", path: ["city"], message: "Please enter the city" });
      if (!v.country) ctx.addIssue({ code: "custom", path: ["country"], message: "Please enter the country" });
    }
    // An emergency contact needs at least a name and a phone number.
    if (v.emergencyName || v.emergencyPhone || v.emergencyRelation) {
      if (!v.emergencyName) ctx.addIssue({ code: "custom", path: ["emergencyName"], message: "Please enter their name" });
      if (!v.emergencyPhone) ctx.addIssue({ code: "custom", path: ["emergencyPhone"], message: "Please enter their phone number" });
    }
  });

export type ContactDetailsInput = z.input<typeof contactDetailsSchema>;
export type ContactDetailsValues = z.output<typeof contactDetailsSchema>;

export const CONTACT_FIELDS = Object.keys(contactDetailsSchema.shape) as (keyof ContactDetailsValues)[];

export const emptyContactDetails: ContactDetailsValues = {
  phone: "",
  addressLine1: "",
  addressLine2: "",
  postalCode: "",
  city: "",
  country: "",
  language: "",
  emergencyName: "",
  emergencyRelation: "",
  emergencyPhone: "",
};

/** Which parts changed, by group name. Logged instead of the values. */
export function changedContactGroups(before: ContactDetailsValues, after: ContactDetailsValues) {
  const groups: Record<string, (keyof ContactDetailsValues)[]> = {
    phone: ["phone"],
    address: ["addressLine1", "addressLine2", "postalCode", "city", "country"],
    language: ["language"],
    emergency_contact: ["emergencyName", "emergencyRelation", "emergencyPhone"],
  };
  return Object.entries(groups)
    .filter(([, fields]) => fields.some((f) => before[f] !== after[f]))
    .map(([group]) => group);
}
