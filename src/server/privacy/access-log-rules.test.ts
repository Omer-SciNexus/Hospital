import { describe, expect, it } from "vitest";
import { buildAccessLog, type AccessEvent } from "./access-log-rules";

const t = (minutes: number) => new Date(Date.UTC(2026, 11, 7, 12, 0) + minutes * 60_000);
const view = (minutes: number, actorId: string, actorRole: string, details: Record<string, unknown>): AccessEvent => ({
  at: t(minutes),
  actorId,
  actorRole,
  action: "patient.record_viewed",
  details,
});

describe("buildAccessLog", () => {
  it("shows role and departments, never who it was", () => {
    const [row] = buildAccessLog([view(0, "user-123", "nurse", { basis: "department", departments: "cardiology" })]);
    expect(row.who).toBe("Nurse, Cardiology");
    expect(row.reason).toBe("Your care in their department");
    expect(JSON.stringify(row)).not.toContain("user-123");
  });

  it("joins views by the same person and reason within an hour", () => {
    const rows = buildAccessLog([
      view(100, "a", "doctor", { basis: "care_team" }),
      view(70, "a", "doctor", { basis: "care_team" }),
      view(20, "a", "doctor", { basis: "care_team" }),
      view(-100, "a", "doctor", { basis: "care_team" }),
    ]);
    expect(rows.map((r) => r.views)).toEqual([3, 1]);
    expect(rows[0].from).toBe(t(20).toISOString());
    expect(rows[0].at).toBe(t(100).toISOString());
  });

  it("keeps different people and different reasons apart", () => {
    const rows = buildAccessLog([
      view(3, "a", "doctor", { basis: "care_team" }),
      view(2, "b", "doctor", { basis: "care_team" }),
      view(1, "a", "doctor", { basis: "department", departments: "neurology" }),
    ]);
    expect(rows).toHaveLength(3);
  });

  it("marks emergency access and its start, with the reason category only", () => {
    const rows = buildAccessLog([
      view(5, "a", "doctor", { basis: "emergency", accessId: "x" }),
      { at: t(4), actorId: "a", actorRole: "doctor", action: "patient.emergency_access", details: { accessId: "x", category: "emergency" } },
    ]);
    expect(rows.every((r) => r.emergency)).toBe(true);
    expect(rows[1].reason).toBe("Emergency access started (Emergency care)");
  });

  it("names reception and copes with old rows without details", () => {
    const rows = buildAccessLog([view(2, "r", "reception", { screen: "reception" }), view(1, "d", "doctor", {}), { ...view(0, "e", "", {}), actorRole: null, details: null }]);
    expect(rows.map((r) => r.who)).toEqual(["Reception", "Doctor", "Staff"]);
    expect(rows[0].reason).toBe("Reception desk");
    expect(rows[1].reason).toBe("Record opened");
  });
});
