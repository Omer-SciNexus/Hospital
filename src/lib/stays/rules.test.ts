import { describe, expect, it } from "vitest";
import { BEDS_PER_ADD } from "@/config/stays";
import { admitSchema, bedStatusSchema, dischargeSchema, moveAllowed, parseBedLabels, sbarSchema, wardSchema } from "./rules";

const id = "0193a4b2-7c1d-7e3f-8a9b-0c1d2e3f4a5b";

describe("parseBedLabels", () => {
  it("reads ranges, lists and both together", () => {
    expect(parseBedLabels("1-4")).toEqual({ ok: true, labels: ["1", "2", "3", "4"] });
    expect(parseBedLabels("b1-b3, Side room")).toEqual({ ok: true, labels: ["B1", "B2", "B3", "Side room"] });
    expect(parseBedLabels("A1; A2\nA3")).toEqual({ ok: true, labels: ["A1", "A2", "A3"] });
  });

  it("refuses empty input, counting down, too many beds and twice the same bed", () => {
    expect(parseBedLabels(" , ").ok).toBe(false);
    expect(parseBedLabels("5-1").ok).toBe(false);
    expect(parseBedLabels(`1-${BEDS_PER_ADD + 1}`).ok).toBe(false);
    expect(parseBedLabels("1-3, 2")).toMatchObject({ ok: false, error: expect.stringMatching(/twice/) });
    expect(parseBedLabels("x".repeat(30)).ok).toBe(false);
  });
});

describe("schemas", () => {
  it("needs a known department for a ward", () => {
    expect(wardSchema.safeParse({ name: "Ward 3B", department: "cardiology" }).success).toBe(true);
    expect(wardSchema.safeParse({ name: "Ward 3B", department: "nowhere" }).success).toBe(false);
    expect(wardSchema.safeParse({ name: "  ", department: "cardiology" }).success).toBe(false);
  });

  it("needs a reason when a bed is closed", () => {
    expect(bedStatusSchema.safeParse({ bedId: id, status: "closed", reason: "" }).success).toBe(false);
    expect(bedStatusSchema.safeParse({ bedId: id, status: "closed", reason: "cleaning" }).success).toBe(true);
    expect(bedStatusSchema.safeParse({ bedId: id, status: "open" }).success).toBe(true);
  });

  it("admits with a reason, a bed is optional", () => {
    expect(admitSchema.parse({ patientId: id, wardId: id, bedId: "", reason: " Chest pain " })).toMatchObject({ bedId: null, reason: "Chest pain" });
    expect(admitSchema.safeParse({ patientId: id, wardId: id, reason: "" }).success).toBe(false);
    expect(admitSchema.safeParse({ patientId: id, wardId: "ward", reason: "Chest pain" }).success).toBe(false);
  });

  it("discharges to a known place", () => {
    expect(dischargeSchema.parse({ stayId: id, destination: "home" }).endCare).toBe(false);
    expect(dischargeSchema.safeParse({ stayId: id, destination: "moon" }).success).toBe(false);
  });

  it("needs at least one SBAR part", () => {
    const empty = { stayId: id, situation: " ", background: "", assessment: "", recommendation: "" };
    expect(sbarSchema.safeParse(empty).success).toBe(false);
    expect(sbarSchema.safeParse({ ...empty, recommendation: "Check blood sugar at 22:00" }).success).toBe(true);
  });
});

describe("moveAllowed", () => {
  it("lets nurses move within the department and doctors anywhere", () => {
    expect(moveAllowed("nurse", "cardiology", "cardiology")).toBe(true);
    expect(moveAllowed("nurse", "cardiology", "neurology")).toBe(false);
    expect(moveAllowed("doctor", "cardiology", "neurology")).toBe(true);
  });
});
