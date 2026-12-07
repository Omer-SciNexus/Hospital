import { describe, expect, it } from "vitest";
import { describeDevice } from "./device";

const UA = {
  chromeWindows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  edgeWindows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  safariIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1",
  firefoxLinux: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
};

describe("describeDevice", () => {
  it("names common browsers and systems", () => {
    expect(describeDevice(UA.chromeWindows)).toBe("Chrome on Windows");
    expect(describeDevice(UA.edgeWindows)).toBe("Edge on Windows");
    expect(describeDevice(UA.safariMac)).toBe("Safari on Mac");
    expect(describeDevice(UA.safariIphone)).toBe("Safari on iPhone or iPad");
    expect(describeDevice(UA.chromeIphone)).toBe("Chrome on iPhone or iPad");
    expect(describeDevice(UA.firefoxLinux)).toBe("Firefox on Linux");
    expect(describeDevice(UA.chromeAndroid)).toBe("Chrome on Android");
    expect(describeDevice(UA.samsung)).toBe("Samsung Internet on Android");
  });

  it("copes with missing or odd values", () => {
    expect(describeDevice(null)).toBe("Unknown browser");
    expect(describeDevice("  ")).toBe("Unknown browser");
    expect(describeDevice("curl/8.4.0")).toBe("Unknown browser");
    expect(describeDevice("SomeBot (Windows)")).toBe("A browser on Windows");
  });

  it("never includes version numbers", () => {
    for (const ua of Object.values(UA)) expect(describeDevice(ua)).not.toMatch(/\d/);
  });
});
