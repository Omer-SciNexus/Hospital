/**
 * Profile and GDPR: contact details, who opened my record, download my data, change email
 * (old address first), delete my account (7-day wait, cancelled by signing in, final purge).
 */
import { expect, test } from "@playwright/test";
import { Devices, npmScript, onBase, patientPerson, registerRecord, runId, signUp, staffPerson, type Device } from "./support/app";
import { auditCount, closeDb, count, exec, rows, userId, value } from "./support/db";
import { mailCount, mailLink, waitMail } from "./support/mail";

test.describe.configure({ mode: "serial" });

const run = runId();
const P = { ...patientPerson("greta", "Greta Privacy", run), newEmail: `greta.new.${run}@example.com` };
const REC = staffPerson("rosa", "Rosa Desk", "reception", "", run);
const NURSE = staffPerson("nils", "Nils Ward", "nurse", "cardiology", run);
const RECORD = { given: "Greta", family: `Privacy${run}`, birth: "1985-03-14" };

let devices: Devices;
let rec: Device, nurse: Device, A: Device, anon: Device;
let uid = "", pid = "";

const deleteAfter = () => value(`select coalesce("deleteAfter"::text, 'none') from users where id = $1`, [uid]);

async function deleteMyAccount(password: string) {
  await A.go("/dashboard/privacy");
  await A.page.fill("#del-password", password);
  await A.page.check("input[type=checkbox]");
  await A.click("Delete my account");
}

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: reception, nurse (cardiology) and a patient with a linked record", async () => {
  rec = await devices.staff(REC);
  nurse = await devices.staff(NURSE);
  A = await devices.open("patient");
  await signUp(A, P);
  await A.waitPath("/dashboard");
  uid = await userId(P.email);
  // Linking itself is tested in reception.spec.ts.
  pid = await registerRecord(rec, RECORD);
  await exec(`update patients set "userId" = $1, "linkedAt" = now() where id = $2`, [uid, pid]);
});

test("my profile: contact details, saved without values in the audit trail", async () => {
  await A.go("/dashboard");
  await A.see("My profile");
  await A.see("Privacy & my data");
  await A.go("/dashboard/profile");
  await A.see("Reception and the doctors and nurses caring for you can see these details");

  await A.page.fill("#cd-phone", "+49 30 1234567");
  await A.page.fill("#cd-city", "Berlin");
  await A.click("Save profile");
  await A.see("Please enter the street and number");
  await A.see("Please enter the postal code");

  await A.page.fill("#cd-address1", "Hauptstrasse 12");
  await A.page.fill("#cd-postal", "10115");
  await A.page.fill("#cd-country", "Germany");
  await A.page.selectOption("#cd-language", "de");
  await A.page.fill("#cd-em-name", "Erik Privacy");
  await A.page.fill("#cd-em-relation", "Brother");
  await A.page.fill("#cd-em-phone", "+49 171 9876543");
  await A.click("Save profile");
  await A.see("Profile saved");
  expect(await value(`select phone||'|'||city||'|'||language||'|'||"emergencyName" from contact_details where "userId" = $1`, [uid])).toBe(
    "+49 30 1234567|Berlin|de|Erik Privacy",
  );
  expect(await auditCount("profile.contact_updated", `"actorId" = $1 and details->>'changed' = 'phone,address,language,emergency_contact'`, [uid])).toBe(1);
  expect(await count(`select count(*) from audit_events where "actorId" = $1 and (details::text ilike '%Berlin%' or details::text ilike '%1234567%')`, [uid])).toBe(0);

  await A.go("/dashboard/profile");
  await expect(A.page.locator("#cd-em-phone")).toHaveValue("+49 171 9876543");
});

test("staff see the contact details, and the patient sees who opened the record", async () => {
  await rec.go(`/dashboard/reception/${pid}`);
  for (const part of ["+49 30 1234567", "Hauptstrasse 12", "Erik Privacy", "German"]) await rec.see(part);
  await rec.page.selectOption("#dc-department", "cardiology");
  await rec.click("Add");
  await expect.poll(() => count(`select count(*) from department_care where "patientId" = $1 and "endedAt" is null`, [pid])).toBe(1);

  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.see("Erik Privacy");
  await nurse.see("+49 171 9876543");
  await nurse.go(`/dashboard/patients/${pid}`);
  expect(await auditCount("patient.record_viewed", `"targetId" = $1 and details->>'departments' = 'cardiology'`, [pid])).toBe(2);

  await A.go("/dashboard/privacy");
  const log = await A.page.locator("[aria-label='Who opened my record'] li").allInnerTexts();
  expect(log.some((t) => t.includes("Nurse, Cardiology") && t.includes("Your care in their department") && t.includes("2 times")), log.join(" / ")).toBe(true);
  expect(log.some((t) => t.includes("Reception") && t.includes("Reception desk")), log.join(" / ")).toBe(true);
  await A.dontSee(NURSE.name);
  await A.dontSee(REC.name);
});

test("download my data", async () => {
  const res = await A.fetch("/api/account/export");
  const body = Buffer.from(res.bytes).toString("utf8");
  expect(res.status).toBe(200);
  expect(res.disposition).toMatch(/attachment; filename="my-data-\d{4}-\d{2}-\d{2}\.json"/);
  expect(res.cache).toBe("no-store");
  const data = JSON.parse(body);
  expect(data.account.email).toBe(P.email);
  expect(data.contactDetails.city).toBe("Berlin");
  expect(data.hospitalRecord.hospitalNumber).toMatch(/^AH/);
  expect(data.whoOpenedMyRecord.length).toBeGreaterThanOrEqual(2);

  const tokens = await rows<{ token: string }>(`select token from sessions where "userId" = $1`, [uid]);
  expect(tokens.length).toBeGreaterThan(0);
  for (const { token } of tokens) expect(body.includes(token), "no session tokens").toBe(false);
  expect(body).not.toMatch(/"password"/i);
  expect(body).not.toContain(NURSE.name);
  expect(await auditCount("account.data_exported", `"actorId" = $1`, [uid])).toBe(1);

  anon = await devices.open("anon");
  await anon.go("/");
  expect((await anon.fetch("/api/account/export")).status, "not without signing in").toBe(401);
});

test("change email: the old address confirms first, then the new one", async () => {
  await nurse.go("/dashboard/settings");
  const staffChange = await nurse.page.evaluate(async () => {
    const res = await fetch("/api/auth/change-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ newEmail: "x@example.com" }) });
    return { status: res.status, body: await res.text() };
  });
  expect(staffChange.status, "staff can't change their own email").toBe(403);
  expect(staffChange.body).toContain("STAFF_EMAIL_MANAGED");
  await nurse.see("Staff emails are changed by an admin");
  await expect(nurse.page.locator("#acc-new-email")).toHaveCount(0);

  await A.go("/dashboard/settings");
  await A.page.fill("#acc-new-email", P.newEmail);
  await A.click("Send confirmation link");
  await A.see("Check your current inbox");
  await waitMail(P.email, "Confirm the change");
  expect(await mailCount(P.newEmail, "Confirm your new email")).toBe(0);

  await A.go(onBase(await mailLink(P.email, "Confirm the change")));
  await A.see("one more step");
  expect(A.path()).toContain("/email-change");
  const newLink = onBase(await mailLink(P.newEmail, "Confirm your new email"));
  expect(await value(`select email from users where id = $1`, [uid]), "not changed yet").toBe(P.email);

  await A.go(newLink);
  await A.see("Your email is changed");
  expect(await value(`select email from users where id = $1`, [uid])).toBe(P.newEmail);
  await waitMail(P.email, "email was changed");

  await A.go(newLink);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await mailCount(P.email, "email was changed"), "opening the link again sends no second notice").toBe(1);
  expect(await auditCount("auth.email_changed", `"actorId" = $1`, [uid])).toBe(1);
});

test("delete my account: closed at once, cancelled by signing in", async () => {
  await nurse.go("/dashboard/privacy");
  await nurse.see("Staff accounts are closed by an admin");
  await expect(nurse.page.locator("#del-password")).toHaveCount(0);

  await deleteMyAccount("not my password at all");
  await A.see("Your password is not right");
  expect(await deleteAfter()).toBe("none");

  await A.page.fill("#del-password", P.pw);
  await A.click("Delete my account");
  await A.waitPath("/account-closed");
  await A.see("Your account is closed");
  expect(await value(`select round(extract(epoch from ("deleteAfter" - now())) / 86400) from users where id = $1`, [uid])).toBe("7");
  expect(await count(`select count(*) from sessions where "userId" = $1`, [uid])).toBe(0);
  await waitMail(P.newEmail, "will be deleted");
  await A.go("/dashboard");
  expect(A.path()).toBe("/sign-in");

  expect(await A.signIn(P.newEmail, P.pw)).toBe("");
  await A.waitPath("/dashboard");
  expect(await deleteAfter()).toBe("none");
  expect(await auditCount("account.deletion_cancelled", `"actorId" = $1`, [uid])).toBe(1);
  await waitMail(P.newEmail, "will not be deleted");
});

test("after 7 days the account is deleted; the hospital record stays", async () => {
  await deleteMyAccount(P.pw);
  await A.waitPath("/account-closed");
  // Pretend the 7 days are over, then run the clean-up as a scheduler would.
  await exec(`update users set "deleteAfter" = now() - interval '1 minute' where id = $1`, [uid]);
  expect(npmScript("data:housekeeping")).toMatch(/Deleted [1-9]\d* account/);

  expect(
    await value(
      `select (select count(*) from users where id = $1)::text || (select count(*) from contact_details where "userId" = $1)::text
            || (select count(*) from known_devices where "userId" = $1)::text || (select count(*) from accounts where "userId" = $1)::text`,
      [uid],
    ),
    "login, contact details and devices are gone",
  ).toBe("0000");
  expect(await value(`select coalesce("userId", 'none')||'|'||coalesce("linkedAt"::text, 'none') from patients where id = $1`, [pid])).toBe("none|none");
  expect(await auditCount("account.deleted", `"targetId" = $1`, [uid])).toBe(1);
  expect(await auditCount("patient.account_unlinked", `"targetId" = $1 and details->>'reason' = 'account_deleted'`, [pid])).toBe(1);
  expect(await auditCount("auth.sign_in", `"actorId" = $1`, [uid]), "old audit rows are kept").toBeGreaterThanOrEqual(1);
  await waitMail(P.newEmail, "was deleted");
  expect(await A.signIn(P.newEmail, P.pw)).toContain("not right");

  await rec.go(`/dashboard/reception/${pid}`);
  await rec.see("No online account is linked");
  await rec.dontSee("Erik Privacy");
});

test("privacy notice explains profile, access log and deletion", async () => {
  await anon.go("/privacy");
  await anon.see("My profile");
  await anon.see("Privacy & my data");
  await anon.see("delete it after 7 days");
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
