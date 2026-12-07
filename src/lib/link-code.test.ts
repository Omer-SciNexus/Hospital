import { describe, expect, it } from "vitest";
import { formatLinkCode, normalizeLinkCode } from "./link-code";

describe("normalizeLinkCode", () => {
  it("accepts the printed form", () => {
    expect(normalizeLinkCode("7KQ2M-X9PDA")).toBe("7KQ2MX9PDA");
  });

  it("ignores case, spaces and dashes", () => {
    expect(normalizeLinkCode(" 7kq2m x9pda ")).toBe("7KQ2MX9PDA");
    expect(normalizeLinkCode("7kq-2mx-9pda")).toBe("7KQ2MX9PDA");
  });

  it("reads letters that look like digits as digits", () => {
    expect(normalizeLinkCode("OOOOO-IIIII")).toBe("0000011111");
    expect(normalizeLinkCode("lllll00000")).toBe("1111100000");
  });

  it("refuses the wrong length or characters outside the alphabet", () => {
    expect(normalizeLinkCode("7KQ2M-X9PD")).toBeNull();
    expect(normalizeLinkCode("7KQ2M-X9PDAA")).toBeNull();
    expect(normalizeLinkCode("UUUUU-UUUUU")).toBeNull();
    expect(normalizeLinkCode("7KQ2M!X9PDA")).toBeNull();
    expect(normalizeLinkCode("")).toBeNull();
  });
});

describe("formatLinkCode", () => {
  it("splits into two groups of five", () => {
    expect(formatLinkCode("7KQ2MX9PDA")).toBe("7KQ2M-X9PDA");
  });
});
