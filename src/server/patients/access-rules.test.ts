import { describe, expect, it } from "vitest";
import { clinicalRoleOf } from "@/config/access";
import { decideAccess } from "./access-rules";

const now = new Date("2026-12-07T10:00:00Z");
const later = new Date("2026-12-07T12:00:00Z");
const earlier = new Date("2026-12-07T09:00:00Z");
const none = { inCareTeam: false, departments: [], emergency: null, now };

describe("decideAccess", () => {
  it("gives nothing to staff who do not treat patients", () => {
    expect(decideAccess({ ...none, clinicalRole: null, inCareTeam: true, departments: ["cardiology"] })).toBeNull();
  });

  it("gives nothing to a doctor with no link to the patient", () => {
    expect(decideAccess({ ...none, clinicalRole: "doctor" })).toBeNull();
  });

  it("prefers care team, then department, then emergency", () => {
    const emergency = { id: "e1", expiresAt: later };
    expect(decideAccess({ ...none, clinicalRole: "nurse", inCareTeam: true, departments: ["cardiology"], emergency })).toEqual({ basis: "care_team" });
    expect(decideAccess({ ...none, clinicalRole: "nurse", departments: ["cardiology"], emergency })).toEqual({ basis: "department", departments: ["cardiology"] });
    expect(decideAccess({ ...none, clinicalRole: "doctor", emergency })).toEqual({ basis: "emergency", accessId: "e1", expiresAt: later });
  });

  it("ignores emergency access that has run out", () => {
    expect(decideAccess({ ...none, clinicalRole: "doctor", emergency: { id: "e1", expiresAt: earlier } })).toBeNull();
    expect(decideAccess({ ...none, clinicalRole: "doctor", emergency: { id: "e1", expiresAt: now } })).toBeNull();
  });
});

describe("clinicalRoleOf", () => {
  it("finds the treating role, doctor first", () => {
    expect(clinicalRoleOf(["admin", "nurse", "doctor"])).toBe("doctor");
    expect(clinicalRoleOf(["nurse"])).toBe("nurse");
    expect(clinicalRoleOf(["reception", "admin", "patient"])).toBeNull();
    expect(clinicalRoleOf(undefined)).toBeNull();
  });
});
