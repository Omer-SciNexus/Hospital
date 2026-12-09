/**
 * Reception: register a hospital record, search, make a one-time code after an ID check;
 * a patient links their account with it; wrong tries, used codes, unlinking, audit trail.
 */
import { expect, test } from "@playwright/test";
import { Devices, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, value } from "./support/db";
import { waitMail } from "./support/mail";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("rita", "Rita Desk", "reception", "", run);
const PAT = patientPerson("maria", "Maria Rossi", run);
const PAT2 = patientPerson("otto", "Otto Other", run);
const RECORD = { given: "Maria", family: `Rossi${run}`, birth: "1985-03-14" };
const CODE_FORM = /^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/;

let devices: Devices;
let rec: Device, pat: Device, pat2: Device;
let recordId = "", recordPath = "", mrn = "";
const codes: string[] = [];

const failCount = (email: string) =>
  count(`select count(*) from audit_events a join users u on u.id = a."actorId" where u.email = $1 and a.action = 'patient.link_failed'`, [email]);

async function makeCode(idDocument: string) {
  await rec.page.selectOption("#mc-doc", idDocument);
  await rec.page.check("label input[type=checkbox]");
  await rec.click("Make code");
  const code = (await rec.page.locator("[data-testid=link-code]").textContent())!.trim();
  codes.push(code);
  return code;
}

async function redeem(d: Device, code: string, birth: string) {
  await d.go("/dashboard/link-record");
  await d.page.fill("#lr-code", code);
  await d.page.fill("#lr-birth", birth);
  await d.page.click("button[type=submit]");
}

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("receptionist joins and sees Reception in the menu", async () => {
  rec = await devices.staff(REC);
  await rec.see("Reception");
  await rec.see("Open reception");
  await rec.dontSee("Staff accounts");
});

test("register a record; the same person twice is refused", async () => {
  recordId = await registerRecord(rec, RECORD);
  recordPath = rec.path();
  mrn = await value(`select mrn from patients where id = $1`, [recordId]);
  expect(mrn).toMatch(/^AH\d{8}$/);
  await rec.see(`Maria ${RECORD.family}`);
  await rec.see("Born Mar 14, 1985");

  await rec.go("/dashboard/reception");
  await rec.page.fill("#rp-given", "maria");
  await rec.page.fill("#rp-family", RECORD.family.toUpperCase());
  await rec.page.fill("#rp-birth", RECORD.birth);
  await rec.click("Register patient");
  await rec.see("already exists");
  await rec.see("Open the existing record");
  expect(await count(`select count(*) from patients where "familyName" ilike $1`, [RECORD.family])).toBe(1);
});

test("search by name and birth date, and by hospital number", async () => {
  await rec.page.fill("#rs-family", RECORD.family.slice(0, -1).toLowerCase());
  await rec.page.fill("#rs-birth", RECORD.birth);
  await rec.click("Search");
  await rec.see("1 record found");

  await rec.page.locator("label").filter({ hasText: "Hospital number" }).click();
  await rec.page.fill("#rs-mrn", mrn.toLowerCase());
  await rec.click("Search");
  await rec.see("1 record found");
  await rec.see(mrn);

  await rec.page.fill("#rs-mrn", "12345");
  await rec.click("Search");
  await rec.see("looks like AH12345678");
});

test("make a code: ID type and ID check needed, shown once, stored as a hash", async () => {
  await rec.go(recordPath);
  await rec.click("Make code");
  await rec.see("Choose the ID document");
  await rec.page.selectOption("#mc-doc", "passport");
  await rec.click("Make code");
  await rec.see("confirm that you checked the ID");
  await rec.page.check("label input[type=checkbox]");
  await rec.click("Make code");
  const code = (await rec.page.locator("[data-testid=link-code]").textContent())!.trim();
  codes.push(code);
  expect(code).toMatch(CODE_FORM);
  await expect(rec.page.locator("img[alt^='QR code']")).toBeVisible();
  expect(await count(`select count(*) from patient_link_codes where "codeHash" ilike $1`, [`%${code.replace("-", "")}%`])).toBe(0);
  expect(await value(`select length("codeHash") from patient_link_codes where "patientId" = $1 limit 1`, [recordId])).toBe("64");

  const [slip] = await Promise.all([rec.context.waitForEvent("page"), rec.click("Print slip")]);
  await expect(slip.locator("body")).toContainText(code);
  const slipText = await slip.locator("body").innerText();
  expect(slipText).toContain("My hospital record");
  expect(slipText, "no patient name on the slip").not.toContain(RECORD.family);
  await slip.close();

  await rec.click("Done");
  await rec.see("A code was already given");
});

test("a new code replaces the old one; staff can't use their own code", async () => {
  const code2 = await makeCode("national_id");
  expect(code2).not.toBe(codes[0]);
  expect(await count(`select count(*) from patient_link_codes where "patientId" = $1 and "revokedAt" is null`, [recordId])).toBe(1);
  await rec.click("Done");

  await exec(`update users set roles = array_append(roles, 'patient') where email = $1`, [REC.email]);
  await redeem(rec, code2, RECORD.birth);
  await rec.see("You made this code yourself");
  await exec(`update users set roles = array_remove(roles, 'patient') where email = $1`, [REC.email]);
  await rec.go("/dashboard/link-record");
  await rec.seeNotFound();
  await rec.go("/dashboard/staff");
  await rec.seeNotFound();
});

test("patient links the record with the code", async () => {
  pat = await devices.patient(PAT);
  await pat.see("Already a patient here?");
  await pat.see("I have a code");
  await pat.see("My hospital record");
  await pat.go("/dashboard/reception");
  await pat.seeNotFound();
  await pat.go("/dashboard/patients");
  await pat.seeNotFound();

  await redeem(pat, "12345", RECORD.birth);
  await pat.see("10 letters and numbers");
  expect(await failCount(PAT.email), "a typo is not a wrong try").toBe(0);

  await redeem(pat, codes[0], RECORD.birth);
  await pat.see("The code or the birth date is not right");
  await redeem(pat, codes[1], "1985-03-15");
  await pat.see("The code or the birth date is not right");
  expect(await value(`select "failedAttempts" from patient_link_codes where "patientId" = $1 and "revokedAt" is null and "usedAt" is null`, [recordId])).toBe("1");

  await redeem(pat, codes[1].toLowerCase().replace("-", " "), RECORD.birth);
  await pat.see("Your account is now linked");
  await pat.see(mrn);
  await waitMail(PAT.email, "is linked to your hospital record");
  await pat.go("/dashboard");
  await pat.see(mrn);
  expect(await value(`select u.email from patients p join users u on u.id = p."userId" where p.id = $1`, [recordId])).toBe(PAT.email);
});

test("a used code does not work again", async () => {
  pat2 = await devices.patient(PAT2);
  await redeem(pat2, codes[1], RECORD.birth);
  await pat2.see("The code or the birth date is not right");
});

test("reception removes the link with a reason", async () => {
  await rec.go(recordPath);
  await rec.see("Linked");
  await rec.click("Remove link");
  await rec.page.locator("[role=dialog]").waitFor();
  await rec.click("Remove link", "[role=dialog]");
  await rec.see("Please write a short reason");
  await rec.page.fill("#unlink-reason", "Patient asked at the desk");
  await rec.click("Remove link", "[role=dialog]");
  await rec.see("Check ID and make a code");
  await waitMail(PAT.email, "no longer linked");
  await makeCode("residence_permit");
  await rec.click("Done");
});

test("wrong tries: 5 on a code blocks it, 5 in a day block the account", async () => {
  await exec(`update patient_link_codes set "failedAttempts" = 4 where "patientId" = $1 and "usedAt" is null and "revokedAt" is null`, [recordId]);
  await redeem(pat2, codes[2], "1990-01-01");
  await pat2.see("not right");
  expect(await value(`select "failedAttempts" from patient_link_codes where "patientId" = $1 order by "createdAt" desc limit 1`, [recordId])).toBe("5");

  for (const bad of ["AAAAA-AAAAA", "BBBBB-BBBBB", "CCCCC-CCCCC"]) {
    await redeem(pat2, bad, RECORD.birth);
    await pat2.see("not right");
  }
  await redeem(pat2, codes[2], RECORD.birth);
  await pat2.see("Too many wrong tries");
  expect(await failCount(PAT2.email), "the blocked try is not even checked").toBe(5);
  expect(await value(`select coalesce("userId", 'none') from patients where id = $1`, [recordId])).toBe("none");
});

test("audit trail: every step, but no codes or search words", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" = $1`, [recordId]);
  for (const a of ["patient.registered", "patient.record_viewed", "patient.link_code_created", "patient.account_linked", "patient.account_unlinked", "patient.link_failed"]) {
    expect(actions).toContain(a);
  }
  expect(await count(`select count(*) from audit_events where action = 'patient.search' and at > now() - interval '1 hour'`)).toBeGreaterThanOrEqual(2);
  expect(await count(`select count(*) from audit_events where details::text ilike $1`, [`%${RECORD.family}%`])).toBe(0);
  for (const code of codes) {
    expect(await count(`select count(*) from audit_events where details::text ilike $1 or details::text ilike $2`, [`%${code.replace("-", "")}%`, `%${code}%`])).toBe(0);
  }
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
