/**
 * Accounts: sign-up that never tells whether an email is known, email check before sign-in,
 * leaked passwords, demo screens closed, and the admin's Staff accounts screen
 * (invite, switch off and on, reset two-step login).
 */
import { expect, test } from "@playwright/test";
import { Devices, onBase, patientPerson, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, value } from "./support/db";
import { mailCount, mailLink, waitMail } from "./support/mail";
import { freshCode } from "./support/totp";

test.describe.configure({ mode: "serial" });

const run = runId();
const ADMIN = staffPerson("una", "Una Admin", "admin", "", run);
const NURSE = staffPerson("noel", "Noel Nurse", "nurse", "cardiology", run);
const P = patientPerson("pia", "Pia Signup", run);

let devices: Devices;
let admin: Device, nurse: Device, pia: Device;

/** The admin's list row of one staff member. */
const staffRow = () => admin.page.locator("li").filter({ hasText: NURSE.email });

async function confirmDialog(button: string) {
  await admin.page.locator("[role=dialog]").waitFor();
  await admin.click(button, "[role=dialog]");
}

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("sign-up: a leaked password is refused", async () => {
  pia = await devices.open("pia");
  await pia.go("/sign-up");
  await pia.page.fill("#su-name", P.name);
  await pia.page.fill("#su-email", P.email);
  await pia.page.fill("#su-password", "password12345");
  await pia.page.fill("#su-confirm", "password12345");
  await pia.page.check("input[type=checkbox]");
  await pia.page.click("button[type=submit]");
  await pia.see("This password has appeared in a data leak");
  expect(await count(`select count(*) from users where email = $1`, [P.email])).toBe(0);
});

test("sign-up: no sign-in before the email is confirmed", async () => {
  await pia.go("/sign-up");
  await pia.page.fill("#su-name", P.name);
  await pia.page.fill("#su-email", P.email);
  await pia.page.fill("#su-password", P.pw);
  await pia.page.fill("#su-confirm", P.pw);
  await pia.page.check("input[type=checkbox]");
  await pia.page.click("button[type=submit]");
  await pia.see("Check your inbox");
  await waitMail(P.email, "Confirm your email");

  expect(await pia.signIn(P.email, P.pw)).toContain("Please confirm your email first");
  await waitMail(P.email, "Confirm your email", 2);
  await pia.go(onBase(await mailLink(P.email, "Confirm your email")));
  await pia.waitPath("/dashboard");
  expect(await value(`select "emailVerified"::text from users where email = $1`, [P.email])).toBe("true");
  expect(await value(`select array_to_string(roles, ',') from users where email = $1`, [P.email])).toBe("patient");
});

test("sign-up with a known email looks the same, and tells the owner by email", async () => {
  const other = await devices.open("other");
  await signUpOnly(other, { name: "Someone Else", email: P.email, pw: `another long pass ${run} x` });
  await other.see("Check your inbox");
  await waitMail(P.email, "You already have");
  expect(await count(`select count(*) from users where email = $1`, [P.email])).toBe(1);
});

test("forgot password with an unknown email looks the same and sends nothing", async () => {
  const ghost = `ghost.${run}@example.com`;
  await pia.go("/forgot-password");
  await pia.page.fill("#fp-email", ghost);
  await pia.page.click("button[type=submit]");
  await pia.see("Check your inbox");
  await new Promise((r) => setTimeout(r, 1500));
  expect(await mailCount(ghost, "")).toBe(0);
});

test("real mode closes the screens that still run on demo data", async () => {
  for (const path of ["/dashboard/invoices", "/dashboard/messages", "/dashboard/records"]) {
    await pia.go(path);
    expect(pia.path(), path).toBe("/dashboard");
  }
  await pia.go("/dashboard/staff");
  await pia.seeNotFound();
});

test("admin invites a nurse from the Staff accounts screen", async () => {
  admin = await devices.staff(ADMIN);
  await admin.go("/dashboard/staff");
  await admin.page.fill("#inv-email", NURSE.email);
  await admin.page.locator("label").filter({ hasText: /^Nurse$/ }).locator("input").check();
  await admin.page.locator("label").filter({ hasText: /^Cardiology$/ }).locator("input").check();
  await admin.click("Send invite");
  await admin.see(`Invite sent to ${NURSE.email}`);

  nurse = await devices.open("nurse");
  await nurse.go(onBase(await mailLink(NURSE.email, "You are invited")));
  await nurse.page.fill("#inv-name", NURSE.name);
  await nurse.page.fill("#inv-password", NURSE.pw);
  await nurse.page.fill("#inv-confirm", NURSE.pw);
  await nurse.page.click("button[type=submit]");
  await nurse.see("Account created");
  expect(await value(`select array_to_string(roles, ',')||'|'||array_to_string(departments, ',') from users where email = $1`, [NURSE.email])).toBe("nurse|cardiology");

  // Staff must set up two-step login before anything else.
  await nurse.signIn(NURSE.email, NURSE.pw);
  await nurse.waitPath("/two-factor/setup");
  await nurse.go("/dashboard/settings");
  await nurse.waitPath("/two-factor/setup");

  await admin.go("/dashboard/staff");
  await expect(staffRow()).toContainText("Two-step login not set up");
});

test("nurse sets up two-step login", async () => {
  await nurse.page.fill("#tfs-password", NURSE.pw);
  await nurse.page.click("button[type=submit]");
  await nurse.page.locator("details code").waitFor({ state: "attached" });
  nurse.secret = (await nurse.page.locator("details code").textContent())!.trim();
  await nurse.page.fill("#tfs-code", "000000");
  await nurse.page.click("button[type=submit]");
  await nurse.see("That code is not right");
  await nurse.page.fill("#tfs-code", await freshCode(nurse.secret));
  await nurse.page.click("button[type=submit]");
  await nurse.see("I saved my backup codes");
  await nurse.page.check("input[type=checkbox]");
  await nurse.click("Done");
  await nurse.waitPath("/dashboard");
  await admin.go("/dashboard/staff");
  await expect(staffRow()).not.toContainText("Two-step login not set up");
});

test("admin switches the account off and on again", async () => {
  await staffRow().getByRole("button", { name: "Switch off" }).click();
  await confirmDialog("Switch off");
  await admin.see("Account switched off");
  await expect(staffRow()).toContainText("Switched off");
  await waitMail(NURSE.email, "was switched off");

  await nurse.go("/dashboard");
  expect(nurse.path(), "signed out at once").toBe("/sign-in");
  expect(await nurse.signIn(NURSE.email, NURSE.pw)).toContain("switched off");

  await staffRow().getByRole("button", { name: "Switch on" }).click();
  await confirmDialog("Switch on");
  await admin.see("Account switched on");
  await nurse.signInStaff(NURSE);
});

test("admin resets two-step login: the nurse sets it up again", async () => {
  await admin.go("/dashboard/staff");
  await staffRow().getByRole("button", { name: "Reset two-step" }).click();
  await confirmDialog("Reset two-step login");
  await admin.see("Two-step login reset");
  await waitMail(NURSE.email, "two-step login was reset");
  await nurse.go("/dashboard");
  expect(nurse.path()).toBe("/sign-in");
  await nurse.signIn(NURSE.email, NURSE.pw);
  await nurse.waitPath("/two-factor/setup");
});

test("audit trail has no passwords or emails of unknown people", async () => {
  expect(await count(`select count(*) from audit_events where details::text ilike $1`, [`%ghost.${run}%`])).toBe(0);
  expect(await count(`select count(*) from audit_events where details::text ilike $1`, [`%long pass ${run}%`])).toBe(0);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});

/** Fills in the sign-up form without waiting for any email. */
async function signUpOnly(d: Device, p: { name: string; email: string; pw: string }) {
  await d.go("/sign-up");
  await d.page.fill("#su-name", p.name);
  await d.page.fill("#su-email", p.email);
  await d.page.fill("#su-password", p.pw);
  await d.page.fill("#su-confirm", p.pw);
  await d.page.check("input[type=checkbox]");
  await d.page.click("button[type=submit]");
}
