/**
 * Sign-in protection: new-device email, "where you are signed in", sign out everywhere,
 * pause after wrong passwords (also for unknown emails), password reset, staff two-step login.
 */
import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Devices, joinAsStaff, onBase, patientPerson, runId, signUp, staffPerson, type Device } from "./support/app";
import { auditCount, closeDb, count, rows, userId } from "./support/db";
import { AUTH_SECRET } from "./support/env";
import { mailCount, mailLink, mailText, waitMail } from "./support/mail";
import { freshCode } from "./support/totp";

test.describe.configure({ mode: "serial" });

const run = runId();
const P = { ...patientPerson("petra", "Petra Guard", run), pw2: `petra new pass ${run} word` };
const GHOST = `nobody.${run}@example.com`;
const STAFF = staffPerson("sam", "Sam Staff", "nurse", "cardiology", run);

/** The lock row's key: a keyed hash of the email, so the table holds no email addresses. */
const lockKey = (email: string) => createHmac("sha256", AUTH_SECRET).update(`sign-in:${email}`).digest("hex");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

let devices: Devices;
let A: Device, B: Device, C: Device;
let pid = "";
let pausedMessage = "";

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("first browser: no new-device email", async () => {
  A = await devices.open("A");
  await signUp(A, P);
  pid = await userId(P.email);
  expect(pid).toBeTruthy();

  // The confirm link signs in. Sign out and in again on the same browser.
  await A.go("/dashboard");
  if (A.path() !== "/sign-in") await A.signOut();
  expect(await A.signIn(P.email, P.pw)).toBe("");
  await A.waitPath("/dashboard");

  const cookie = await A.cookie("aurelia_device");
  expect(cookie, "device cookie set").toBeTruthy();
  expect(cookie!.httpOnly, "page scripts can't read it").toBe(true);
  expect(cookie!.sameSite).toBe("Lax");
  expect(cookie!.expires).toBeGreaterThan(Date.now() / 1000 + 300 * 86_400);
  expect(await count(`select count(*) from known_devices where "userId" = $1`, [pid])).toBe(1);
  expect(await count(`select count(*) from known_devices where "deviceHash" = $1`, [cookie!.value]), "stored as a hash, not the cookie value").toBe(0);
  await pause(1500);
  expect(await mailCount(P.email, "New sign-in")).toBe(0);
});

test("second browser: 'New sign-in' email", async () => {
  B = await devices.open("B");
  expect(await B.signIn(P.email, P.pw)).toBe("");
  await B.waitPath("/dashboard");
  const alert = await mailText(P.email, "New sign-in");
  expect(alert).toMatch(/Device: Chrome on Windows|Device: Chrome on Linux|Device: Chrome on macOS/);
  expect(alert).toContain("/dashboard/settings");
  expect(await auditCount("auth.sign_in", `"actorId" = $1 and details->>'newDevice' = 'true'`, [pid])).toBe(1);
  expect(await count(`select count(*) from audit_events where "actorId" = $1 and details::text ilike $2`, [pid, `%${P.email}%`]), "no email in the log").toBe(0);
});

test("settings: where you are signed in, sign-in history, no tokens in the page", async () => {
  await A.go("/dashboard/settings");
  await A.see("Where you are signed in");
  await A.see("This device");
  await expect(A.page.locator("[aria-label='Signed-in devices'] li")).toHaveCount(2);
  await A.see("Recent sign-ins");
  await A.see("New device");
  const tokens = await rows<{ token: string }>(`select token from sessions where "userId" = $1`, [pid]);
  const html = await A.page.content();
  for (const { token } of tokens) expect(html.includes(token), "session token in the page").toBe(false);
});

test("sign out one other browser, then everywhere else", async () => {
  await A.click("Sign out", "[aria-label='Signed-in devices']");
  await A.see("Device signed out");
  expect(await count(`select count(*) from sessions where "userId" = $1`, [pid])).toBe(1);
  await B.go("/dashboard");
  expect(B.path(), "that browser is signed out").toBe("/sign-in");
  expect(await auditCount("auth.session_revoked", `"actorId" = $1`, [pid])).toBe(1);

  expect(await B.signIn(P.email, P.pw)).toBe("");
  await B.waitPath("/dashboard");
  await pause(1500);
  expect(await mailCount(P.email, "New sign-in"), "known browser: no second email").toBe(1);

  await A.go("/dashboard/settings");
  await A.click("Sign out everywhere else");
  await A.see("Signed out everywhere else");
  await A.see("You are not signed in anywhere else.");
  await B.go("/dashboard");
  expect(B.path()).toBe("/sign-in");
  expect(await count(`select count(*) from sessions where "userId" = $1`, [pid])).toBe(1);
  expect(await auditCount("auth.signed_out_everywhere", `"actorId" = $1 and details->>'sessions' = '1'`, [pid])).toBe(1);
});

test("5 wrong passwords pause sign-in, even with the right password", async () => {
  C = await devices.open("C");
  const wrong: string[] = [];
  for (let i = 0; i < 5; i++) wrong.push(await C.signIn(P.email, `wrong password ${i} xx`));
  for (const message of wrong) expect(message).toContain("not right");
  pausedMessage = await C.signIn(P.email, P.pw);
  expect(pausedMessage).toContain("paused");

  await waitMail(P.email, "is paused");
  await pause(1000);
  expect(await mailCount(P.email, "is paused"), "the pause email is sent once").toBe(1);
  expect(await auditCount("auth.sign_in_failed", `"targetId" = $1`, [pid])).toBe(5);
  expect(await auditCount("auth.sign_in_paused", `"targetId" = $1`, [pid])).toBe(1);
  expect(await auditCount("auth.sign_in_failed", `"targetId" = $1 and ip is null`, [pid]), "with the IP address").toBe(0);
  expect(await count(`select count(*) from sign_in_failures where key = $1 and "lockedUntil" > now()`, [lockKey(P.email)])).toBe(1);
  expect(await count(`select count(*) from sign_in_failures where key ilike $1`, [`%${run}%`]), "keyed by a hash, not the email").toBe(0);

  await A.go("/dashboard");
  expect(A.path(), "the patient's other browser stays signed in").not.toBe("/sign-in");
});

test("an email without an account looks exactly the same", async () => {
  const ghost: string[] = [];
  for (let i = 0; i < 6; i++) ghost.push(await C.signIn(GHOST, `wrong password ${i} xx`));
  for (const message of ghost.slice(0, 5)) expect(message).toContain("not right");
  expect(ghost[5]).toBe(pausedMessage);
  expect(await count(`select count(*) from audit_events where details::text ilike $1`, [`%${GHOST}%`])).toBe(0);
});

test("a password reset ends the pause", async () => {
  await C.go("/forgot-password");
  await C.page.fill("#fp-email", P.email);
  await C.page.click("button[type=submit]");
  await C.go(onBase(await mailLink(P.email, "Reset your")));
  await C.page.fill("#rp-password", P.pw2);
  await C.page.fill("#rp-confirm", P.pw2);
  await C.page.click("button[type=submit]");
  await C.see("Password changed");
  expect(await count(`select count(*) from sign_in_failures where key = $1`, [lockKey(P.email)])).toBe(0);

  expect(await C.signIn(P.email, P.pw2)).toBe("");
  await C.waitPath("/dashboard");
  await waitMail(P.email, "New sign-in", 2);
  await C.go("/dashboard/settings");
  await C.see("Wrong password");
  await C.see("Sign-in paused");
  await A.go("/dashboard");
  expect(A.path(), "the reset signed out the old browser").toBe("/sign-in");
});

test("staff: the new-device email waits for the two-step code", async () => {
  const S1 = await devices.open("S1");
  await joinAsStaff(S1, STAFF);
  const S2 = await devices.open("S2");
  S2.secret = S1.secret;

  await S2.signIn(STAFF.email, "wrong staff password xx");
  await S2.signIn(STAFF.email, STAFF.pw);
  await S2.page.locator("#tf-code").waitFor();
  await pause(1500);
  expect(await mailCount(STAFF.email, "New sign-in"), "password right, code not yet: no email").toBe(0);

  // The setup used this 30 seconds' code, so this waits for the next one.
  await S2.page.fill("#tf-code", await freshCode(S2.secret));
  await S2.page.click("button[type=submit]");
  await S2.waitPath("/dashboard");
  await waitMail(STAFF.email, "New sign-in");

  const sid = await userId(STAFF.email);
  expect(await count(`select count(*) from sign_in_failures where key = $1`, [lockKey(STAFF.email)]), "the right password cleared the wrong one").toBe(0);
  expect(await auditCount("auth.sign_in", `"actorId" = $1 and details->>'via' = '/two-factor/verify-totp' and details->>'newDevice' = 'true'`, [sid])).toBe(1);
  expect(await S2.page.evaluate(async () => (await fetch("/api/auth/list-sessions")).status), "Better Auth's session list is closed").toBe(404);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
