import { describe, expect, it } from "vitest";
import { scheduleSchema, slugify } from "./schemas";
import { buildSlots, isFreeStart, patientCanChange, slotsForDay, type SlotRules } from "./slots";
import { addDays, formatTime, weekdayOf, zonedParts, zonedTimeToUtc } from "./time";

const TZ = "Europe/Berlin";

/** Monday 14 Dec 2026, 08:00 in Berlin (07:00 UTC, winter time). */
const MONDAY_8AM = new Date("2026-12-14T07:00:00Z");

function rules(over: Partial<SlotRules> = {}): SlotRules {
  return {
    hours: [{ weekday: 1, startMinute: 9 * 60, endMinute: 11 * 60 }],
    visitMinutes: 30,
    daysOff: [],
    busy: [],
    now: MONDAY_8AM,
    timeZone: TZ,
    daysAhead: 14,
    minNoticeMinutes: 0,
    ...over,
  };
}

describe("time zone helpers", () => {
  it("turns hospital time into UTC in winter and summer", () => {
    expect(zonedTimeToUtc("2026-12-14", 9 * 60, TZ)?.toISOString()).toBe("2026-12-14T08:00:00.000Z");
    expect(zonedTimeToUtc("2026-07-06", 9 * 60, TZ)?.toISOString()).toBe("2026-07-06T07:00:00.000Z");
  });

  it("has no time for the hour skipped when clocks go forward", () => {
    // 29 March 2026: 02:00 → 03:00 in Berlin.
    expect(zonedTimeToUtc("2026-03-29", 2 * 60 + 30, TZ)).toBeNull();
    expect(zonedTimeToUtc("2026-03-29", 3 * 60, TZ)?.toISOString()).toBe("2026-03-29T01:00:00.000Z");
  });

  it("knows the day, minute and weekday in hospital time", () => {
    // 23:30 UTC on Sunday is already Monday in Berlin.
    expect(zonedParts(new Date("2026-12-13T23:30:00Z"), TZ)).toEqual({ day: "2026-12-14", minute: 30, weekday: 1 });
    expect(weekdayOf("2026-12-20")).toBe(7);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(formatTime(new Date("2026-12-14T08:30:00Z"), TZ)).toBe("09:30");
  });
});

describe("free times", () => {
  it("splits the hours into visits", () => {
    expect(slotsForDay(rules(), "2026-12-14").map((s) => s.time)).toEqual(["09:00", "09:30", "10:00", "10:30"]);
  });

  it("leaves out a part visit at the end of a block", () => {
    const r = rules({ visitMinutes: 45 });
    expect(slotsForDay(r, "2026-12-14").map((s) => s.time)).toEqual(["09:00", "09:45"]);
  });

  it("leaves out booked times, also when a booking only overlaps", () => {
    const busy = [{ startsAt: new Date("2026-12-14T08:15:00Z"), endsAt: new Date("2026-12-14T08:45:00Z") }];
    expect(slotsForDay(rules({ busy }), "2026-12-14").map((s) => s.time)).toEqual(["10:00", "10:30"]);
  });

  it("leaves out days off and days outside the window", () => {
    const r = rules({ daysOff: [{ firstDay: "2026-12-21", lastDay: "2026-12-21" }] });
    expect(slotsForDay(r, "2026-12-21")).toEqual([]);
    expect(slotsForDay(r, "2026-12-28")).toEqual([]); // day 15, outside 14 days
    expect(slotsForDay(rules(), "2026-12-07")).toEqual([]); // in the past
  });

  it("needs the minimum notice", () => {
    const r = rules({ now: new Date("2026-12-14T07:40:00Z"), minNoticeMinutes: 60 }); // 08:40 Berlin
    expect(slotsForDay(r, "2026-12-14").map((s) => s.time)).toEqual(["10:00", "10:30"]);
  });

  it("covers every day in the window", () => {
    const days = buildSlots(rules());
    expect(days).toHaveLength(14);
    expect(days.filter((d) => d.slots.length).map((d) => d.day)).toEqual(["2026-12-14", "2026-12-21"]);
  });

  it("accepts only real free start times", () => {
    expect(isFreeStart(rules(), new Date("2026-12-14T08:30:00Z"))).toBe(true);
    expect(isFreeStart(rules(), new Date("2026-12-14T08:10:00Z"))).toBe(false);
    expect(isFreeStart(rules(), new Date("2026-12-15T08:30:00Z"))).toBe(false); // Tuesday, no hours
  });
});

describe("changing a visit", () => {
  it("is allowed online until 48 hours before", () => {
    const start = new Date("2026-12-16T09:00:00Z");
    expect(patientCanChange(start, new Date("2026-12-14T09:00:00Z"))).toBe(true);
    expect(patientCanChange(start, new Date("2026-12-14T09:01:00Z"))).toBe(false);
  });
});

describe("weekly hours form", () => {
  const ok = { visitMinutes: 30, hours: [{ weekday: 1, startMinute: 540, endMinute: 780 }] };

  it("accepts normal hours", () => {
    expect(scheduleSchema.safeParse(ok).success).toBe(true);
  });

  it("refuses overlaps, odd steps, too-short blocks and unknown visit lengths", () => {
    const bad = (v: object) => scheduleSchema.safeParse({ ...ok, ...v }).error?.issues[0]?.message;
    expect(bad({ hours: [...ok.hours, { weekday: 1, startMinute: 720, endMinute: 900 }] })).toBe("Monday: two blocks of hours overlap");
    expect(bad({ hours: [{ weekday: 2, startMinute: 545, endMinute: 780 }] })).toBe("Tuesday: please use steps of 15 minutes");
    expect(bad({ visitMinutes: 60, hours: [{ weekday: 3, startMinute: 540, endMinute: 570 }] })).toBe("Wednesday: 09:00–09:30 is shorter than one visit");
    expect(bad({ hours: [{ weekday: 4, startMinute: 300, endMinute: 600 }] })).toBe("Thursday: hours must be between 06:00 and 22:00");
    expect(bad({ visitMinutes: 25 })).toBe("Please choose a visit length");
  });
});

describe("slugify", () => {
  it("makes a clean web address from a name", () => {
    expect(slugify("Dr. Anna Müller")).toBe("anna-muller");
    expect(slugify("Prof. Dr. med. Jürgen Groß")).toBe("jurgen-gross");
    expect(slugify("  Łukasz  Nowak ")).toBe("lukasz-nowak");
    expect(slugify("Søren Kierkegaard")).toBe("soren-kierkegaard");
    expect(slugify("Dr.")).toBe("doctor");
  });
});
