import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

const real = {
  DATABASE_URL: "postgresql://aurelia:aurelia@localhost:5433/aurelia",
  BETTER_AUTH_SECRET: "x".repeat(32),
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  SMTP_HOST: "localhost",
  MAIL_FROM: "Aurelia <no-reply@aurelia.local>",
};

describe("parseServerEnv", () => {
  it("lets the demo run with no settings", () => {
    expect(parseServerEnv({}, true).DATABASE_URL).toBeUndefined();
    expect(parseServerEnv({ DATABASE_URL: "" }, true).DATABASE_URL).toBeUndefined();
  });

  it("accepts a full real-mode setup", () => {
    const env = parseServerEnv({ ...real, SMTP_PORT: "1025" }, false);
    expect(env.DATABASE_URL).toBe(real.DATABASE_URL);
    expect(env.SMTP_PORT).toBe(1025);
  });

  it("names every missing setting in real mode", () => {
    expect(() => parseServerEnv({}, false)).toThrow(
      "DATABASE_URL, BETTER_AUTH_SECRET, NEXT_PUBLIC_SITE_URL, SMTP_HOST, MAIL_FROM are required",
    );
    expect(() => parseServerEnv({ ...real, DATABASE_URL: "  " }, false)).toThrow(/^DATABASE_URL is required/);
  });

  it("refuses bad values", () => {
    expect(() => parseServerEnv({ DATABASE_URL: "mysql://x@localhost/db" }, true)).toThrow(/postgresql/);
    expect(() => parseServerEnv({ BETTER_AUTH_SECRET: "short" }, true)).toThrow(/32 characters/);
    expect(() => parseServerEnv({ NEXT_PUBLIC_SITE_URL: "ftp://x" }, true)).toThrow(/http/);
  });

  it("does not repeat secret values in errors", () => {
    expect(() => parseServerEnv({ DATABASE_URL: "mysql://user:secret@host/db" }, true)).not.toThrow(/secret/);
    expect(() => parseServerEnv({ BETTER_AUTH_SECRET: "hunter2" }, true)).not.toThrow(/hunter2/);
  });
});
