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
  });

  it("keeps demo-only screens closed", () => {
    expect(isLiveDashboardPath("/dashboard/appointments")).toBe(false);
    expect(isLiveDashboardPath("/dashboard/receptionist")).toBe(false);
    expect(isLiveDashboardPath("/dashboard/staff/x")).toBe(false);
  });
});

describe("accountNavFor", () => {
  const hrefs = (roles: string[]) => accountNavFor(roles).map((item) => item.href);

  it("shows each role only its own screens", () => {
    expect(hrefs(["patient"])).toEqual(["/dashboard", "/dashboard/link-record", "/dashboard/profile", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["reception"])).toEqual(["/dashboard", "/dashboard/reception", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["admin"])).toEqual(["/dashboard", "/dashboard/staff", "/dashboard/access-review", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["doctor"])).toEqual(["/dashboard", "/dashboard/patients", "/dashboard/settings", "/dashboard/privacy"]);
    expect(hrefs(["nurse", "patient"])).toEqual([
      "/dashboard",
      "/dashboard/link-record",
      "/dashboard/profile",
      "/dashboard/patients",
      "/dashboard/settings",
      "/dashboard/privacy",
    ]);
  });
});
