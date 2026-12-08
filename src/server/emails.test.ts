import { describe, expect, it } from "vitest";
import {
  accountDeleted,
  accountExists,
  confirmEmailChange,
  deletionCancelled,
  deletionScheduled,
  emailChanged,
  newDeviceSignIn,
  passwordChanged,
  resetPassword,
  signInPaused,
  verifyEmail,
  verifyNewEmail,
} from "./emails";

describe("account emails", () => {
  it("puts the link in both versions", () => {
    const url = "http://localhost:3000/api/auth/verify-email?token=abc";
    const email = verifyEmail("Sara Lind", url);
    expect(email.text).toContain(url);
    expect(email.html).toContain(url);
    expect(email.text).toMatch(/^Hello Sara,/);
  });

  it("escapes names in the HTML version", () => {
    const email = resetPassword(`<script>alert(1)</script> Bad`, "http://localhost:3000/reset?token=x&y=1");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("token=x&amp;y=1");
  });

  it("has a subject and no empty greeting", () => {
    for (const email of [verifyEmail("", "u"), resetPassword(" ", "u"), accountExists("A", "s", "r"), passwordChanged("A"), signInPaused("A", 15, "r"), newDeviceSignIn("A", { device: "d", when: "w", ip: null }, "s"),
      confirmEmailChange("A", "n@x.eu", "u"),
      verifyNewEmail("A", "u"),
      emailChanged("A", "n@x.eu"),
      deletionScheduled("A", "14 December 2026", "s"),
      deletionCancelled("A"),
      accountDeleted("A"),
    ]) {
      expect(email.subject.length).toBeGreaterThan(5);
      expect(email.text).not.toMatch(/^Hello ,/);
    }
  });

  it("names the device in the new-device alert, and leaves out a missing IP", () => {
    const email = newDeviceSignIn("Sara", { device: "Firefox on Linux", when: "7 December 2026, 14:03 UTC", ip: null }, "http://localhost:3000/dashboard/settings");
    expect(email.text).toContain("Device: Firefox on Linux");
    expect(email.text).not.toContain("IP address");
    expect(newDeviceSignIn("Sara", { device: "x", when: "y", ip: "203.0.113.9" }, "s").text).toContain("IP address: 203.0.113.9");
  });
});
