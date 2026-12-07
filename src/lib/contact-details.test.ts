import { describe, expect, it } from "vitest";
import { changedContactGroups, contactDetailsSchema, emptyContactDetails } from "./contact-details";

const issues = (input: object) => {
  const result = contactDetailsSchema.safeParse({ ...emptyContactDetails, ...input });
  return result.success ? [] : result.error.issues.map((i) => i.path.join("."));
};

describe("contact details", () => {
  it("allows an empty profile", () => {
    expect(issues({})).toEqual([]);
  });

  it("checks phone numbers", () => {
    expect(issues({ phone: "+49 30 1234567" })).toEqual([]);
    expect(issues({ phone: "(030) 123-4567" })).toEqual([]);
    expect(issues({ phone: "12345" })).toEqual(["phone"]);
    expect(issues({ phone: "call me maybe" })).toEqual(["phone"]);
  });

  it("needs a full address once one part is given", () => {
    expect(issues({ city: "Berlin" })).toEqual(["addressLine1", "postalCode", "country"]);
    expect(issues({ addressLine1: "Hauptstr. 1", postalCode: "10115", city: "Berlin", country: "Germany" })).toEqual([]);
  });

  it("needs a name and phone for an emergency contact", () => {
    expect(issues({ emergencyRelation: "Sister" })).toEqual(["emergencyName", "emergencyPhone"]);
    expect(issues({ emergencyName: "Eva Lind", emergencyPhone: "+46 8 123 456" })).toEqual([]);
  });

  it("only accepts listed languages", () => {
    expect(issues({ language: "de" })).toEqual([]);
    expect(issues({ language: "xx" })).toEqual(["language"]);
  });

  it("trims spaces", () => {
    const parsed = contactDetailsSchema.parse({ ...emptyContactDetails, phone: "  +49 30 1234567  " });
    expect(parsed.phone).toBe("+49 30 1234567");
  });

  it("names changed groups, not values", () => {
    expect(changedContactGroups(emptyContactDetails, { ...emptyContactDetails, phone: "+49 30 1234567", city: "Berlin" })).toEqual(["phone", "address"]);
    expect(changedContactGroups(emptyContactDetails, emptyContactDetails)).toEqual([]);
  });
});
