import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isPasswordLeaked, LeakCheckUnavailable } from "./leaked-passwords";

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex").toUpperCase();

/** A fake service that answers with these lines and remembers what it was asked. */
function service(lines: string[], status = 200) {
  const asked: string[] = [];
  const fetcher = (async (url: string | URL | Request) => {
    asked.push(String(url));
    return new Response(lines.join("\r\n"), { status });
  }) as typeof fetch;
  return { fetcher, asked };
}

describe("isPasswordLeaked", () => {
  const password = "correct horse battery staple";
  const hash = sha1(password);

  it("sends only the first 5 characters of the hash", async () => {
    const { fetcher, asked } = service([]);
    await isPasswordLeaked(password, fetcher);
    expect(asked).toEqual([`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`]);
    expect(asked[0]).not.toContain(hash.slice(5));
  });

  it("finds a leaked password", async () => {
    const { fetcher } = service(["0018A45C4D1DEF81644B54AB7F969B88D65:1", `${hash.slice(5)}:42`]);
    expect(await isPasswordLeaked(password, fetcher)).toBe(true);
  });

  it("ignores padding lines with a count of 0", async () => {
    const { fetcher } = service([`${hash.slice(5)}:0`]);
    expect(await isPasswordLeaked(password, fetcher)).toBe(false);
  });

  it("says not leaked when the hash is not in the answer", async () => {
    const { fetcher } = service(["0018A45C4D1DEF81644B54AB7F969B88D65:1"]);
    expect(await isPasswordLeaked(password, fetcher)).toBe(false);
  });

  it("throws LeakCheckUnavailable when the service fails or is slow", async () => {
    await expect(isPasswordLeaked(password, service([], 503).fetcher)).rejects.toBeInstanceOf(LeakCheckUnavailable);
    const broken = (async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    }) as typeof fetch;
    await expect(isPasswordLeaked(password, broken)).rejects.toBeInstanceOf(LeakCheckUnavailable);
  });
});
