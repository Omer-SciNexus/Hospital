import { describe, expect, it } from "vitest";
import { ALLERGY_GROUPS } from "@/config/allergies";
import { MEDICINES } from "@/config/medicines";
import { alertSchema, allergiesMatching, allergyLabel, allergySchema, closeSchema } from "./rules";

const id = "01a271f2-6f3a-77b7-870d-a7050c517f55";
const allergy = (over: Partial<{ id: string; groupCode: string | null; otherName: string; status: string }>) => ({
  id: "a",
  groupCode: null,
  otherName: "",
  status: "confirmed",
  ...over,
});

describe("allergySchema", () => {
  it("needs a group from the list, or a name for another allergy", () => {
    expect(allergySchema.safeParse({ patientId: id, group: "penicillins" }).success).toBe(true);
    expect(allergySchema.safeParse({ patientId: id, group: "unicorns" }).success).toBe(false);
    expect(allergySchema.safeParse({ patientId: id, group: "other", otherName: "  " }).success).toBe(false);
    expect(allergySchema.parse({ patientId: id, group: "other", otherName: " Kiwi " })).toMatchObject({ otherName: "Kiwi", severity: "unknown", reaction: "" });
  });
  it("closing needs a reason; alerts come from the fixed list", () => {
    expect(closeSchema.safeParse({ allergyId: id, reason: " " }).success).toBe(false);
    expect(alertSchema.safeParse({ patientId: id, code: "pregnant" }).success).toBe(true);
    expect(alertSchema.safeParse({ patientId: id, code: "vip" }).success).toBe(false);
  });
});

describe("allergiesMatching", () => {
  it("every medicine group exists in the allergy list", () => {
    const codes = new Set(ALLERGY_GROUPS.map((g) => g.code));
    for (const m of MEDICINES) for (const g of m.allergyGroups) expect(codes.has(g), `${m.code} -> ${g}`).toBe(true);
  });

  it("matches a group the medicine belongs to, reported or confirmed", () => {
    const list = [allergy({ id: "p", groupCode: "penicillins" }), allergy({ id: "n", groupCode: "nsaids", status: "reported" }), allergy({ id: "l", groupCode: "latex" })];
    expect(allergiesMatching("amoxicillin-500", list).map((a) => a.id)).toEqual(["p"]);
    expect(allergiesMatching("ibuprofen-400", list).map((a) => a.id)).toEqual(["n"]);
    expect(allergiesMatching("metformin-500", list)).toEqual([]);
  });

  it("ignores allergies that were not confirmed or were removed", () => {
    const list = [allergy({ groupCode: "penicillins", status: "removed" }), allergy({ groupCode: "penicillins", status: "not_confirmed" })];
    expect(allergiesMatching("amoxicillin-500", list)).toEqual([]);
  });

  it("matches a typed-in allergy that names the medicine", () => {
    expect(allergiesMatching("salbutamol-100", [allergy({ otherName: "Salbutamol (shaking)" })])).toHaveLength(1);
    expect(allergiesMatching("amoxicillin-500", [allergy({ otherName: "Kiwi" })])).toHaveLength(0);
  });

  it("labels groups by their list name and others by what was typed", () => {
    expect(allergyLabel({ groupCode: "latex", otherName: "" })).toBe("Latex");
    expect(allergyLabel({ groupCode: null, otherName: "Kiwi" })).toBe("Kiwi");
  });
});
