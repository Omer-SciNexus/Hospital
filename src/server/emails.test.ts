import { describe, expect, it } from "vitest";
import { accountExists, passwordChanged, resetPassword, verifyEmail } from "./emails";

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
    for (const email of [verifyEmail("", "u"), resetPassword(" ", "u"), accountExists("A", "s", "r"), passwordChanged("A")]) {
      expect(email.subject.length).toBeGreaterThan(5);
      expect(email.text).not.toMatch(/^Hello ,/);
    }
  });
});
