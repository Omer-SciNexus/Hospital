import { describe, expect, it } from "vitest";
import { analytesFor, cancelSchema, flagFor, orderSchema, parseLabValue, parseOrderValues, rangeText } from "./rules";

const patientId = "01a271f2-6f3a-77b7-870d-a7050c517f55";

describe("orderSchema", () => {
  it("needs at least one known test and removes doubles", () => {
    expect(orderSchema.safeParse({ patientId, tests: [] }).success).toBe(false);
    expect(orderSchema.safeParse({ patientId, tests: ["xray"] }).success).toBe(false);
    const ok = orderSchema.parse({ patientId, tests: ["cbc", "crp", "cbc"], note: "  fasting  " });
    expect(ok.tests).toEqual(["cbc", "crp"]);
    expect(ok.note).toBe("fasting");
    expect(ok.urgent).toBe(false);
  });
});

describe("parseLabValue", () => {
  it("takes a dot or a comma, and empty means not entered", () => {
    expect(parseLabValue("5.4")).toBe(5.4);
    expect(parseLabValue(" 5,4 ")).toBe(5.4);
    expect(parseLabValue("140")).toBe(140);
    expect(parseLabValue("")).toBeNull();
  });
  it("refuses text, signs, too many decimals and huge numbers", () => {
    for (const bad of ["abc", "-1", "1e3", "5.12345", "1.2.3", "100001"]) {
      expect(typeof parseLabValue(bad), bad).toBe("object");
    }
  });
});

describe("flagFor", () => {
  it("marks values outside the range; the limit itself is normal", () => {
    expect(flagFor(3.8, 3.9, 5.5)).toBe("low");
    expect(flagFor(3.9, 3.9, 5.5)).toBe("normal");
    expect(flagFor(5.5, 3.9, 5.5)).toBe("normal");
    expect(flagFor(5.6, 3.9, 5.5)).toBe("high");
  });
  it("works with only one limit", () => {
    expect(flagFor(0.9, 1, null)).toBe("low");
    expect(flagFor(99, 1, null)).toBe("normal");
    expect(flagFor(6, undefined, 5)).toBe("high");
  });
});

describe("rangeText", () => {
  it("shows both limits, or one", () => {
    expect(rangeText(3.9, 5.5)).toBe("3.9–5.5");
    expect(rangeText(null, 5)).toBe("≤ 5");
    expect(rangeText(1, undefined)).toBe("≥ 1");
    expect(rangeText()).toBe("");
  });
});

describe("parseOrderValues", () => {
  it("lists missing values and refuses values of other tests", () => {
    const partly = parseOrderValues(["cbc"], { hb: "13.5", wbc: "" });
    expect(partly.ok && partly.values.map((v) => v.analyte.code)).toEqual(["hb"]);
    expect(partly.ok && partly.missing).toEqual(["White blood cells", "Platelets"]);
    expect(parseOrderValues(["cbc"], { glu: "5" }).ok).toBe(false);
    const bad = parseOrderValues(["crp"], { crp: "lots" });
    expect(!bad.ok && bad.error).toContain("C-reactive protein");
  });
  it("keeps the order of the test list", () => {
    expect(analytesFor(["electrolytes", "crp"]).map((a) => a.code)).toEqual(["na", "k", "crp"]);
  });
});

describe("cancelSchema", () => {
  it("needs a reason", () => {
    expect(cancelSchema.safeParse({ orderId: patientId, reason: "  " }).success).toBe(false);
    expect(cancelSchema.safeParse({ orderId: patientId, reason: "Sample clotted" }).success).toBe(true);
  });
});
