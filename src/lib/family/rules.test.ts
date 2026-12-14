import { describe, expect, it } from "vitest";
import { accessState, ageOn, childAccessEnds, inviteSchema, maskEmail, receptionGrantSchema } from "./rules";

const day = (s: string) => new Date(`${s}T00:00:00Z`);

describe("ageOn", () => {
  it("counts whole years, the birthday itself included", () => {
    expect(ageOn(day("2010-06-15"), day("2026-06-14"))).toBe(15);
    expect(ageOn(day("2010-06-15"), day("2026-06-15"))).toBe(16);
    expect(ageOn(day("2010-06-15"), day("2026-12-31"))).toBe(16);
  });
});

describe("childAccessEnds", () => {
  it("is the 16th birthday", () => {
    expect(childAccessEnds(day("2015-03-02")).toISOString()).toBe("2031-03-02T00:00:00.000Z");
  });
  it("keeps 29 February: 16 years later is a leap year too", () => {
    expect(childAccessEnds(day("2012-02-29")).toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(childAccessEnds(day("2011-02-28")).toISOString()).toBe("2027-02-28T00:00:00.000Z");
  });
});

describe("accessState", () => {
  const now = day("2026-12-13");
  const base = { acceptedAt: null, inviteExpiresAt: day("2026-12-20"), endsAt: null, endedAt: null };
  it("follows the invite through to the end", () => {
    expect(accessState(base, now)).toBe("invited");
    expect(accessState({ ...base, inviteExpiresAt: day("2026-12-01") }, now)).toBe("invite_expired");
    expect(accessState({ ...base, acceptedAt: day("2026-12-10") }, now)).toBe("active");
    expect(accessState({ ...base, acceptedAt: day("2026-12-10"), endedAt: day("2026-12-12") }, now)).toBe("ended");
  });
  it("ends by itself on the child's 16th birthday", () => {
    expect(accessState({ ...base, acceptedAt: day("2026-01-01"), endsAt: day("2026-12-14") }, now)).toBe("active");
    expect(accessState({ ...base, acceptedAt: day("2026-01-01"), endsAt: day("2026-12-13") }, now)).toBe("ended");
  });
});

describe("schemas", () => {
  it("cleans the email and needs a relation and a level", () => {
    expect(inviteSchema.parse({ email: "  Jo@Example.COM ", relation: "partner", level: "view" }).email).toBe("jo@example.com");
    expect(inviteSchema.safeParse({ email: "jo@example.com", relation: "boss", level: "view" }).success).toBe(false);
    expect(inviteSchema.safeParse({ email: "jo@example.com", relation: "partner", level: "everything" }).success).toBe(false);
  });
  it("reception must confirm the checks", () => {
    const input = { patientId: "0193a4b2-7c1d-7e3f-8a9b-0c1d2e3f4a5b", email: "jo@example.com", relation: "parent", level: "act", proof: "birth_certificate" };
    expect(receptionGrantSchema.safeParse(input).success).toBe(false);
    expect(receptionGrantSchema.safeParse({ ...input, checked: true }).success).toBe(true);
  });
});

describe("maskEmail", () => {
  it("hides most of the name", () => {
    expect(maskEmail("joanna@example.com")).toBe("jo***@example.com");
  });
});
