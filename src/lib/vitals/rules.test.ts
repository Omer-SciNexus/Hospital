import { describe, expect, it } from "vitest";
import { measuredAt, needsReview, news2, vitalsSchema, type News2Input } from "./rules";

const id = "01a271f2-6f3a-77b7-870d-a7050c517f55";
const normal: News2Input = { respRate: 16, spo2: 97, onOxygen: false, systolic: 125, pulse: 72, consciousness: "A", temperature: 36.8 };

describe("news2", () => {
  it("scores a normal set 0, low", () => {
    expect(news2(normal)).toMatchObject({ score: 0, band: "low" });
  });

  it("uses the NEWS2 limits on both sides of each step", () => {
    const score = (over: Partial<News2Input>) => news2({ ...normal, ...over })!.score;
    expect([8, 9, 11, 12, 20, 21, 24, 25].map((respRate) => score({ respRate }))).toEqual([3, 1, 1, 0, 0, 2, 2, 3]);
    expect([91, 92, 93, 94, 95, 96].map((spo2) => score({ spo2 }))).toEqual([3, 2, 2, 1, 1, 0]);
    expect([90, 91, 100, 101, 110, 111, 219, 220].map((systolic) => score({ systolic }))).toEqual([3, 2, 2, 1, 1, 0, 0, 3]);
    expect([40, 41, 50, 51, 90, 91, 110, 111, 130, 131].map((pulse) => score({ pulse }))).toEqual([3, 1, 1, 0, 0, 1, 1, 2, 2, 3]);
    expect([35, 35.1, 36, 36.1, 38, 38.1, 39, 39.1].map((temperature) => score({ temperature }))).toEqual([3, 1, 1, 0, 0, 1, 1, 2]);
    expect(score({ onOxygen: true })).toBe(2);
    expect(["A", "C", "V", "P", "U"].map((c) => score({ consciousness: c as News2Input["consciousness"] }))).toEqual([0, 3, 3, 3, 3]);
  });

  it("puts one value scoring 3 in low-medium, 5-6 in medium, 7+ in high", () => {
    expect(news2({ ...normal, consciousness: "C" })).toMatchObject({ score: 3, band: "low_medium" });
    expect(news2({ ...normal, respRate: 22, pulse: 115, onOxygen: false, spo2: 95 })).toMatchObject({ score: 5, band: "medium" });
    expect(news2({ ...normal, respRate: 26, spo2: 90, onOxygen: true })).toMatchObject({ score: 8, band: "high" });
  });

  it("gives no score when a value it needs is missing", () => {
    expect(news2({ ...normal, temperature: null })).toBeNull();
    expect(news2({ ...normal, consciousness: null })).toBeNull();
  });

  it("only low sets stay off the review list", () => {
    expect(needsReview("low")).toBe(false);
    expect(needsReview(null)).toBe(false);
    expect(needsReview("low_medium")).toBe(true);
    expect(needsReview("high")).toBe(true);
  });
});

describe("vitalsSchema", () => {
  it("needs at least one value, both blood pressure numbers and plausible values", () => {
    expect(vitalsSchema.safeParse({ patientId: id }).success).toBe(false);
    expect(vitalsSchema.safeParse({ patientId: id, weightKg: 72.44 }).data?.weightKg).toBe(72.4);
    expect(vitalsSchema.safeParse({ patientId: id, systolic: 120 }).success).toBe(false);
    expect(vitalsSchema.safeParse({ patientId: id, systolic: 80, diastolic: 120 }).success).toBe(false);
    expect(vitalsSchema.safeParse({ patientId: id, pulse: 720 }).success).toBe(false);
    expect(vitalsSchema.safeParse({ patientId: id, pulse: 72.5 }).success).toBe(false);
    expect(vitalsSchema.safeParse({ patientId: id, temperature: 36.66 }).data?.temperature).toBe(36.7);
    expect(vitalsSchema.safeParse({ patientId: id, pulse: 72, measuredTime: "25:00" }).success).toBe(false);
  });
});

describe("measuredAt", () => {
  // 16 December 2026, 10:00 in Berlin (UTC+1).
  const now = new Date("2026-12-16T09:00:00Z");

  it("is now without a time, and reads the time as hospital time", () => {
    expect(measuredAt("today", "", now)).toEqual({ ok: true, at: now });
    expect(measuredAt("today", "08:30", now)).toEqual({ ok: true, at: new Date("2026-12-16T07:30:00Z") });
    expect(measuredAt("yesterday", "22:15", now)).toEqual({ ok: true, at: new Date("2026-12-15T21:15:00Z") });
  });

  it("refuses the future and more than 24 hours ago", () => {
    expect(measuredAt("today", "11:00", now).ok).toBe(false);
    expect(measuredAt("yesterday", "09:00", now).ok).toBe(false);
  });
});
