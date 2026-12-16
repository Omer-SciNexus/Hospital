import { describe, expect, it } from "vitest";
import { accountNavFor, isLiveDashboardPath } from "./account";

describe("isLiveDashboardPath", () => {
  it("opens live screens and the pages below reception", () => {
    expect(isLiveDashboardPath("/dashboard")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/link-record")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/reception")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/reception/0193a5b2-0000-7000-8000-000000000000")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/patients")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/patients/0193a5b2-0000-7000-8000-000000000000")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/access-review")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/profile")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/privacy")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/appointments")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/schedule")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/doctor-profile")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/visits")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/records")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/messages")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/family")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/family/accept")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/messages/0193a5b2-0000-7000-8000-000000000000")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/doctors/abc")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/results")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/prescriptions")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/vitals")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/rx-queue")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/rx-queue/0193a5b2-0000-7000-8000-000000000000")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/lab-queue")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/lab-queue/0193a5b2-0000-7000-8000-000000000000")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/ward")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/handover")).toBe(true);
    expect(isLiveDashboardPath("/dashboard/wards")).toBe(true);
  });

  it("keeps demo-only screens closed", () => {
    expect(isLiveDashboardPath("/dashboard/analytics")).toBe(false);
    expect(isLiveDashboardPath("/dashboard/appointments/x")).toBe(false);
    expect(isLiveDashboardPath("/dashboard/receptionist")).toBe(false);
    expect(isLiveDashboardPath("/dashboard/staff/x")).toBe(false);
    expect(isLiveDashboardPath("/dashboard/orders")).toBe(false);
    expect(isLiveDashboardPath("/dashboard/rounds")).toBe(false);
  });
});

describe("accountNavFor", () => {
  const hrefs = (roles: string[]) => accountNavFor(roles).map((item) => item.href);

  it("shows each role only its own screens", () => {
    expect(hrefs(["patient"])).toEqual(["/dashboard", "/dashboard/appointments", "/dashboard/messages", "/dashboard/records", "/dashboard/results", "/dashboard/vitals", "/dashboard/prescriptions", "/dashboard/family", "/dashboard/link-record", "/dashboard/profile", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["reception"])).toEqual(["/dashboard", "/dashboard/visits", "/dashboard/reception", "/dashboard/ward", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["admin"])).toEqual(["/dashboard", "/dashboard/staff", "/dashboard/doctors", "/dashboard/wards", "/dashboard/access-review", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["lab"])).toEqual(["/dashboard", "/dashboard/lab-queue", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["pharmacist"])).toEqual(["/dashboard", "/dashboard/rx-queue", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["doctor"])).toEqual(["/dashboard", "/dashboard/schedule", "/dashboard/doctor-profile", "/dashboard/patients", "/dashboard/ward", "/dashboard/results", "/dashboard/prescriptions", "/dashboard/messages", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["nurse", "patient"])).toEqual([
      "/dashboard",
      "/dashboard/appointments",
      "/dashboard/records",
      "/dashboard/family",
      "/dashboard/link-record",
      "/dashboard/profile",
      "/dashboard/patients",
      "/dashboard/ward",
      "/dashboard/results",
      "/dashboard/prescriptions",
      "/dashboard/messages",
      "/dashboard/handover",
      "/dashboard/settings",
      "/dashboard/privacy",
    ]);
  });
});
