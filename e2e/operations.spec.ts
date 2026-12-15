/**
 * Things the live server needs: health answer with version, security headers,
 * and the scheduled clean-up address (only with the right secret).
 */
import { expect, test } from "@playwright/test";
import { BASE_URL } from "./support/env";

const CRON_SECRET = process.env.CRON_SECRET ?? "";

test("health answers with the database state and the version", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body).toMatchObject({ status: "ok", demoMode: false, database: "ok" });
  expect(typeof body.version).toBe("string");
  expect(res.headers()["cache-control"]).toContain("no-store");
});

test("pages carry the security headers", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-powered-by"], "the framework is not named").toBeUndefined();
});

test("the clean-up address refuses a wrong secret", async ({ request }) => {
  const res = await request.post("/api/cron/housekeeping", { headers: { authorization: "Bearer not-the-secret-not-the-secret-not-it" } });
  // 404 when the server has no CRON_SECRET at all, 401 when it has a different one.
  expect([401, 404]).toContain(res.status());
  expect((await request.get("/api/cron/housekeeping")).status(), "only POST").toBe(405);
});

test("the clean-up runs with the right secret and answers with counts only", async ({ request }) => {
  test.skip(!CRON_SECRET, "CRON_SECRET is not set for this test run");
  const res = await request.post(`${BASE_URL}/api/cron/housekeeping`, { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
  for (const key of ["accounts", "sessions", "verifications", "failures", "reminders", "labResultsReleased"]) expect(typeof body[key], key).toBe("number");
  expect(JSON.stringify(body)).not.toContain("@");
});

test("a test version shows its banner on every page", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_TEST_VERSION !== "true", "not a test-version build");
  for (const path of ["/", "/sign-in", "/doctors"]) {
    await page.goto(path);
    await expect(page.getByRole("note").filter({ hasText: "Test version" }), path).toBeVisible();
  }
});
