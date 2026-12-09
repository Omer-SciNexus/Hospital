/**
 * Who can open which patient: department care, care team, "break the glass" emergency
 * access with a reason, access ending, screens per role, admin review, audit trail.
 */
import { expect, test } from "@playwright/test";
import { Devices, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, value } from "./support/db";

test.describe.configure({ mode: "serial" });

const run = runId();
const ADMIN = staffPerson("adaadmin", "Ada Admin", "admin", "", run);
const REC = staffPerson("ritadesk", "Rita Desk", "reception", "", run);
const DOC = staffPerson("carl", "Dr Carl Heart", "doctor", "cardiology", run);
const NURSE = staffPerson("nina", "Nina Ward", "nurse", "cardiology", run);
const DOC2 = staffPerson("nora", "Dr Nora Brain", "doctor,admin", "neurology", run);
const PATIENT = { given: "Paul", family: `Access${run}`, birth: "1970-07-20" };
const NAME = `${PATIENT.given} ${PATIENT.family}`;

let devices: Devices;
let admin: Device, rec: Device, doc: Device, nurse: Device, doc2: Device;
let pid = "";

const noAccess = "You do not have access to this record";

async function breakTheGlass(d: Device, category: string, reason: string) {
  await d.page.selectOption("#bg-category", category);
  await d.page.fill("#bg-reason", reason);
  await d.page.check("label input[type=checkbox]");
  await d.click("Open the record");
  await d.see("Emergency access until");
}

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: admin, reception, two doctors and a nurse", async () => {
  admin = await devices.staff(ADMIN);
  rec = await devices.staff(REC);
  doc = await devices.staff(DOC);
  nurse = await devices.staff(NURSE);
  doc2 = await devices.staff(DOC2);
});

test("reception puts the patient under Cardiology", async () => {
  pid = await registerRecord(rec, PATIENT);
  await rec.page.selectOption("#dc-department", "cardiology");
  await rec.click("Add");
  await rec.see("since");
  expect(await count(`select count(*) from department_care where "patientId" = $1 and "endedAt" is null`, [pid])).toBe(1);
  expect(await rec.page.locator("#dc-department option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))).not.toContain("cardiology");
});

test("the department's doctor and nurse can open the record", async () => {
  await doc.go("/dashboard/patients");
  await doc.see(NAME);
  await doc.see("My departments (");
  await doc.see("Cardiology");
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.see("Under the care of your department");
  await doc.see(NAME);
  expect(await doc.page.title(), "no patient name in the page title").not.toContain(PATIENT.family);

  await doc.click("Join the care team");
  await doc.see("You are in the care team");
  await doc.see("Leave the care team");
  await doc.go("/dashboard/patients");
  await doc.see("My care team (1)");

  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.see("Under the care of your department");
  await nurse.see(DOC.name);
});

test("another department needs a reason: break the glass", async () => {
  await doc2.go("/dashboard/patients");
  await doc2.dontSee(NAME);
  await doc2.page.fill("#rs-family", PATIENT.family);
  await doc2.page.fill("#rs-birth", PATIENT.birth);
  await doc2.click("Search");
  await doc2.see("1 record found");
  await doc2.see("Needs a reason");

  await doc2.go(`/dashboard/patients/${pid}`);
  await doc2.see(noAccess);
  await doc2.dontSee("Care team");
  expect(
    await count(`select count(*) from audit_events a join users u on u.id = a."actorId" where u.email = $1 and a.action = 'patient.access_blocked' and a."targetId" = $2`, [
      DOC2.email,
      pid,
    ]),
  ).toBe(1);

  await doc2.click("Open the record");
  await doc2.see("Choose a reason");
  await doc2.page.selectOption("#bg-category", "emergency");
  await doc2.page.fill("#bg-reason", "short");
  await doc2.click("Open the record");
  await doc2.see("at least 10 characters");
  await doc2.page.fill("#bg-reason", "short - brought in unconscious");
  await doc2.click("Open the record");
  await doc2.see("confirm that you understand");
  await doc2.page.check("label input[type=checkbox]");
  await doc2.click("Open the record");
  await doc2.see("Emergency access until");
  expect(
    await value(
      `select round(extract(epoch from (e."expiresAt" - e."createdAt")) / 3600) from emergency_access e join users u on u.id = e."userId" where u.email = $1`,
      [DOC2.email],
    ),
    "emergency access lasts 4 hours",
  ).toBe("4");
  await doc2.dontSee("Join the care team");
  await doc2.go("/dashboard/patients");
  await doc2.see("Emergency access (open now) (1)");
});

test("access ends with the department care, the care team and the time limit", async () => {
  await rec.go(`/dashboard/reception/${pid}`);
  await rec.click("End");
  await rec.see("No department yet");
  expect(await count(`select count(*) from department_care where "patientId" = $1 and "endedAt" is null`, [pid])).toBe(0);
  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.see(noAccess);

  await doc.go(`/dashboard/patients/${pid}`);
  await doc.see("You are in the care team");
  await doc.click("Leave the care team");
  await doc.see("You left the care team");
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.see(noAccess);

  await exec(`update emergency_access set "expiresAt" = now() - interval '1 minute' from users u where u.id = emergency_access."userId" and u.email = $1`, [DOC2.email]);
  await doc2.go(`/dashboard/patients/${pid}`);
  await doc2.see(noAccess);
  // Open it again, so this admin-doctor has an access of their own waiting for review.
  await breakTheGlass(doc2, "consult", "Asked by cardiology for a neuro opinion");
});

test("screens per role", async () => {
  await rec.go("/dashboard/patients");
  await rec.seeNotFound();
  await doc.go("/dashboard/access-review");
  await doc.seeNotFound();
  await admin.go("/dashboard/patients");
  await admin.seeNotFound();
});

test("admin reviews emergency access, but never their own", async () => {
  await admin.go("/dashboard");
  await admin.see("waiting for review");
  await admin.go("/dashboard/access-review");
  await admin.see(DOC2.name);
  await admin.see(NAME);
  await admin.see("brought in unconscious");
  expect(await admin.text()).toMatch(/opened [1-9]\d* time/);

  await admin.page.locator("li").filter({ hasText: NAME }).filter({ hasText: "brought in unconscious" }).locator("button").first().click();
  await admin.page.locator("[role=dialog]").waitFor();
  await admin.page.locator("[role=dialog] label").filter({ hasText: "Not justified" }).click();
  await admin.click("Save review", "[role=dialog]");
  await admin.see("what happens next");
  await admin.page.locator("[role=dialog] label").filter({ hasText: /^\s*Justified\s*$/ }).click();
  await admin.page.fill("#rv-note", "Checked with the ER lead.");
  await admin.click("Save review", "[role=dialog]");
  await admin.see("Review saved");
  await admin.see("Reviewed by Ada Admin");
  expect(await value(`select "reviewOutcome" from emergency_access where "reviewNote" = 'Checked with the ER lead.' and "patientId" = $1`, [pid])).toBe("justified");

  await doc2.go("/dashboard/access-review");
  await doc2.see("Your own access. Another admin must review it.");
});

test("audit trail: every step and why each view was allowed, without typed reasons", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" = $1`, [pid]);
  for (const a of [
    "patient.department_care_started",
    "patient.department_care_ended",
    "patient.care_team_joined",
    "patient.care_team_left",
    "patient.access_blocked",
    "patient.emergency_access",
    "patient.record_viewed",
  ]) {
    expect(actions).toContain(a);
  }
  const bases = await value(
    `select string_agg(distinct details->>'basis', ',') from audit_events where "targetId" = $1 and action = 'patient.record_viewed' and "actorRole" in ('doctor', 'nurse')`,
    [pid],
  );
  for (const b of ["department", "care_team", "emergency"]) expect(bases).toContain(b);
  expect(await count(`select count(*) from audit_events where action = 'patient.emergency_access_reviewed' and details->>'patientId' = $1`, [pid])).toBe(1);
  expect(await count(`select count(*) from audit_events where details::text ilike '%unconscious%'`)).toBe(0);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
