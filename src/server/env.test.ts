import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

const url = "postgresql://aurelia:aurelia@localhost:5433/aurelia";

describe("parseServerEnv", () => {
  it("lets the demo run without a database", () => {
    expect(parseServerEnv({}, true).DATABASE_URL).toBeUndefined();
    expect(parseServerEnv({ DATABASE_URL: "" }, true).DATABASE_URL).toBeUndefined();
  });

  it("needs a database in real mode", () => {
    expect(() => parseServerEnv({}, false)).toThrow(/DATABASE_URL is required/);
    expect(() => parseServerEnv({ DATABASE_URL: "  " }, false)).toThrow(/DATABASE_URL is required/);
    expect(parseServerEnv({ DATABASE_URL: url }, false).DATABASE_URL).toBe(url);
  });

  it("refuses a URL that is not Postgres", () => {
    expect(() => parseServerEnv({ DATABASE_URL: "mysql://x@localhost/db" }, true)).toThrow(/postgresql/);
  });

  it("does not echo the URL (it holds the password) in errors", () => {
    expect(() => parseServerEnv({ DATABASE_URL: "mysql://user:secret@host/db" }, true)).not.toThrow(/secret/);
  });
});
