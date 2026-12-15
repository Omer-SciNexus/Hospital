import { describe, expect, it } from "vitest";
import { decideSchema, handOutSchema, prescribeSchema, repeatProblem, repeatsLeft, stopSchema } from "./rules";

const id = "01a271f2-6f3a-77b7-870d-a7050c517f55";

describe("prescribeSchema", () => {
  it("needs a known medicine, a dose and a sensible amount", () => {
    expect(prescribeSchema.safeParse({ patientId: id, medicine: "aspirin-9000", dose: "1 a day", quantity: 30 }).success).toBe(false);
    expect(prescribeSchema.safeParse({ patientId: id, medicine: "amlodipine-5", dose: "  ", quantity: 30 }).success).toBe(false);
    expect(prescribeSchema.safeParse({ patientId: id, medicine: "amlodipine-5", dose: "1 a day", quantity: 0 }).success).toBe(false);
    expect(prescribeSchema.safeParse({ patientId: id, medicine: "amlodipine-5", dose: "1 a day", quantity: 2.5 }).success).toBe(false);
    expect(prescribeSchema.safeParse({ patientId: id, medicine: "amlodipine-5", dose: "1 a day", quantity: 30, repeatsAllowed: 7 }).success).toBe(false);
  });
  it("takes numbers typed as text and sets defaults", () => {
    const ok = prescribeSchema.parse({ patientId: id, medicine: "amlodipine-5", dose: " 1 tablet once a day ", quantity: "30" });
    expect(ok).toMatchObject({ quantity: 30, repeatsAllowed: 0, dose: "1 tablet once a day", reason: "", pharmacyNote: "" });
  });
});

describe("reasons", () => {
  it("stopping, declining and not handing out need a reason; yes does not", () => {
    expect(stopSchema.safeParse({ prescriptionId: id, reason: "" }).success).toBe(false);
    expect(decideSchema.safeParse({ fillId: id, approve: false, reason: "" }).success).toBe(false);
    expect(decideSchema.safeParse({ fillId: id, approve: true }).success).toBe(true);
    expect(handOutSchema.safeParse({ fillId: id, handedOut: false, reason: " " }).success).toBe(false);
    expect(handOutSchema.safeParse({ fillId: id, handedOut: true }).success).toBe(true);
  });
});

describe("repeats", () => {
  const first = { kind: "first", status: "dispensed" };
  it("counts asked-for, waiting and handed-out repeats, not declined ones", () => {
    const fills = [first, { kind: "repeat", status: "dispensed" }, { kind: "repeat", status: "declined" }, { kind: "repeat", status: "cancelled" }];
    expect(repeatsLeft(3, fills)).toBe(2);
    expect(repeatsLeft(1, [...fills, { kind: "repeat", status: "dispensed" }])).toBe(0);
  });

  it("explains why a repeat cannot be asked for", () => {
    expect(repeatProblem({ status: "stopped", repeatsAllowed: 2, fills: [first] })).toContain("stopped");
    expect(repeatProblem({ status: "active", repeatsAllowed: 0, fills: [first] })).toContain("did not allow");
    expect(repeatProblem({ status: "active", repeatsAllowed: 2, fills: [{ kind: "first", status: "to_dispense" }] })).toContain("already open");
    expect(repeatProblem({ status: "active", repeatsAllowed: 2, fills: [{ kind: "first", status: "not_dispensed" }] })).toContain("after the first");
    expect(repeatProblem({ status: "active", repeatsAllowed: 1, fills: [first, { kind: "repeat", status: "dispensed" }] })).toContain("No repeats left");
    expect(repeatProblem({ status: "active", repeatsAllowed: 2, fills: [first] })).toBeNull();
  });
});
