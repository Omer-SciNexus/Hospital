import { describe, expect, it } from "vitest";
import { clientIp } from "./client-ip";

// CLIENT_IP_HEADER is not set in tests, so the header is x-forwarded-for.
const headers = (value?: string) => new Headers(value === undefined ? {} : { "x-forwarded-for": value });

describe("clientIp", () => {
  it("takes a single address", () => {
    expect(clientIp(headers("203.0.113.7"))).toBe("203.0.113.7");
    expect(clientIp(headers("  2001:db8::1 "))).toBe("2001:db8::1");
  });

  it("refuses a list, because its first entry can be written by anyone", () => {
    expect(clientIp(headers("1.2.3.4, 203.0.113.7"))).toBeNull();
  });

  it("returns null without the header", () => {
    expect(clientIp(headers())).toBeNull();
    expect(clientIp(headers(""))).toBeNull();
  });
});
