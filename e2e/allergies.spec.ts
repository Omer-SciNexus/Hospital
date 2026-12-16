/**
 * Allergies and alerts: doctors and nurses add them, patients and family members who may act
 * report allergies, a doctor or nurse confirms or does not add them, prescribing a matching
 * medicine (or approving a repeat) needs a reason, the pharmacy sees the allergies. Nothing is
 * deleted and what an allergy is never changes (also in the database). Audit events hold ids only.
 */
import { expect, test } from "@playwright/test";
import { Devices, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, userId, value } from "./support/db";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("rhea", "Rhea Desk", "reception", "", run);
const DOC = staffPerson("ada", "Dr Ada Hive", "doctor", "cardiology", run);
const NURSE = staffPerson("nell", "Nell Ward", "nurse", "cardiology", run);
const PHARM = staffPerson("pia", "Pia Counter", "pharmacist", "", run);
const PAT = patientPerson("ivy", "Ivy Rash", run);
const FAM = patientPerson("ian", "Ian Rash", run);
const RECORD = { given: "Ivy", family: `Rash${run}`, birth: "1960-02-14" };
const NAME = `${RECORD.given} ${RECORD.family}`;
const PENICILLINS = "Penicillins (e.g. amoxicillin)";
const OVERRIDE = `Tolerated amoxicillin in 2025 ${run}`;
const NOT_ADDED = `Eats peanuts without problems ${run}`;

let devices: Devices;
let rec: Device, doc: Device, nurse: Device, pharm: Device, pat: Device, fam: Device;
let pid = "";
let accessId = "";

const allergy = (d: Device, label: string) => d.page.locator(`li[aria-label="Allergy: ${label}"]`);
const allergyId = (label: { group?: string; other?: string }) =>
  value(`select id from allergies where "patientId" = $1 and ${label.group ? `"groupCode" = $2` : `"otherName" = $2`} order by "createdAt" desc limit 1`, [pid, label.group ?? label.other]);
const openFill = (medicine: string) =>
  value(`select f.id from prescription_fills f join prescriptions p on p.id = f."prescriptionId" where p."patientId" = $1 and p."medicineCode" = $2 and f.status = 'to_dispense'`, [pid, medicine]);

async function addAllergy(d: Device, group: string, extra: { other?: string; reaction?: string; severity?: string } = {}) {
  await d.click("Add an allergy");
  await d.page.selectOption("#al-group", group);
  if (extra.other) await d.page.fill("#al-other", extra.other);
  if (extra.reaction) await d.page.fill("#al-reaction", extra.reaction);
  if (extra.severity) await d.page.selectOption("#al-severity", extra.severity);
  await d.click("Add the allergy", "form[aria-label='Add the allergy']");
}

async function report(d: Device, group: string, extra: { other?: string; severity?: string } = {}) {
  await d.click("Tell us about an allergy");
  await d.page.selectOption("#al-group", group);
  if (extra.other) await d.page.fill("#al-other", extra.other);
  if (extra.severity) await d.page.selectOption("#al-severity", extra.severity);
  await d.click("Send to the care team");
  await d.see("Thank you. A doctor or nurse will check it.");
}

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: reception, a Cardiology doctor and nurse, pharmacy, a patient and a family member", async () => {
  rec = await devices.staff(REC);
  doc = await devices.staff(DOC);
  nurse = await devices.staff(NURSE);
  pharm = await devices.staff(PHARM);
  pat = await devices.patient(PAT);
  fam = await devices.patient(FAM);

  pid = await registerRecord(rec, RECORD);
  await rec.page.selectOption("#mc-doc", "passport");
  await rec.page.check("label input[type=checkbox]");
  await rec.click("Make code");
  const code = (await rec.page.locator("[data-testid=link-code]").textContent())!.trim();
  await rec.click("Done");
  await rec.page.selectOption("#dc-department", "cardiology");
  await rec.click("Add");
  await expect.poll(() => count(`select count(*) from department_care where "patientId" = $1 and "endedAt" is null`, [pid])).toBe(1);

  await pat.go("/dashboard/link-record");
  await pat.page.fill("#lr-code", code);
  await pat.page.fill("#lr-birth", RECORD.birth);
  await pat.page.click("button[type=submit]");
  await pat.see("Your account is now linked");

  // A family member who may act (family access itself is tested in family.spec.ts).
  accessId = await value(
    `insert into family_access (id, "patientId", "userId", level, relation, "grantedBy", "inviteEmail", "acceptedAt")
     values (gen_random_uuid(), $1, $2, 'act', 'child', 'patient', $3, now()) returning id`,
    [pid, await userId(FAM.email), FAM.email],
  );
});

test("a new record is not checked yet; the nurse marks it: no known allergies", async () => {
  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.see("Allergies & alerts");
  await nurse.see("The list was not checked with the patient yet");
  await nurse.click("Checked: no known allergies");
  await nurse.see("Marked as checked");
  await nurse.see("No known allergies.");
  await nurse.see(`by ${NURSE.name} (nurse)`);
});

test("the nurse adds an allergy and an alert; the same one twice is refused; the database keeps them as they are", async () => {
  await nurse.go(`/dashboard/patients/${pid}`);
  await addAllergy(nurse, "penicillins", { reaction: "Hives and swelling", severity: "severe" });
  await nurse.see("Allergy added");
  await expect(allergy(nurse, PENICILLINS)).toContainText("Severe");
  await expect(allergy(nurse, PENICILLINS)).toContainText("Reaction: Hives and swelling");

  await nurse.go(`/dashboard/patients/${pid}`);
  await addAllergy(nurse, "penicillins");
  await nurse.see("This is already on the record.");
  await nurse.click("Close", "form[aria-label='Add the allergy']");

  await nurse.click("Add an alert");
  await nurse.page.selectOption("#alert-code", "interpreter");
  await nurse.page.fill("#alert-note", "Turkish");
  await nurse.click("Add the alert");
  await nurse.see("Alert added");
  await nurse.see("Needs an interpreter · Turkish");

  const id = await allergyId({ group: "penicillins" });
  await expect(exec(`update allergies set "groupCode" = 'latex' where id = $1`, [id])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`delete from allergies where id = $1`, [id])).rejects.toThrow(/cannot be deleted/);
  await expect(exec(`insert into allergies (id, "patientId", "groupCode", status, "addedRole", "confirmedAt") values (gen_random_uuid(), $1, 'penicillins', 'confirmed', 'doctor', now())`, [pid])).rejects.toThrow(
    /already on the record/,
  );
  await expect(exec(`insert into allergies (id, "patientId", "groupCode", status, "addedRole", "confirmedAt") values (gen_random_uuid(), $1, 'latex', 'confirmed', 'patient', now())`, [pid])).rejects.toThrow(
    /patients report them/,
  );
  await expect(exec(`insert into patient_alerts (id, "patientId", code, "addedRole") values (gen_random_uuid(), $1, 'interpreter', 'nurse')`, [pid])).rejects.toThrow(/already on the record/);
});

test("the patient sees them and reports an allergy; a family member who may act reports one too", async () => {
  await pat.go("/dashboard/link-record");
  await pat.see(PENICILLINS);
  await pat.see("Needs an interpreter · Turkish");
  await report(pat, "other", { other: "Ibuprofen tablets", severity: "mild" });
  await expect(allergy(pat, "Ibuprofen tablets")).toContainText("Reported by the patient, not checked yet");

  await fam.go(`/dashboard/family/${accessId}`);
  await fam.see(PENICILLINS);
  await report(fam, "peanuts");
  expect(await value(`select "addedRole" from allergies where id = $1`, [await allergyId({ group: "peanuts" })])).toBe("family");

  // Already reported: refused.
  await pat.go("/dashboard/link-record");
  await pat.click("Tell us about an allergy");
  await pat.page.selectOption("#al-group", "peanuts");
  await pat.click("Send to the care team");
  await pat.see("This allergy is already on the record.");
});

test("staff see what patients reported; a doctor confirms one and does not add the other", async () => {
  await doc.go("/dashboard/patients");
  const list = doc.page.locator("ul[aria-label='Allergies reported by patients, to check']");
  await expect(list.locator("li").filter({ hasText: NAME })).toHaveCount(2);

  await doc.go(`/dashboard/patients/${pid}`);
  const ibu = allergy(doc, "Ibuprofen tablets");
  await ibu.getByRole("button", { name: "Confirm…" }).click();
  await ibu.locator("select[id^=al-c-severity-]").selectOption("moderate");
  await ibu.getByRole("button", { name: "Confirm", exact: true }).click();
  await doc.see("Allergy confirmed");
  await expect(ibu).toContainText("Moderate");
  await expect(ibu).toContainText(`confirmed`);

  const nuts = allergy(doc, "Peanuts");
  await nuts.getByRole("button", { name: "Do not add…" }).click();
  await nuts.getByRole("button", { name: "Do not add it" }).click();
  await doc.see("Please give a short reason");
  await nuts.locator("input[id^=al-close-]").fill(NOT_ADDED);
  await nuts.getByRole("button", { name: "Do not add it" }).click();
  await doc.see("Not added to the record");

  await doc.go("/dashboard/patients");
  await doc.dontSee("Allergies reported by patients, to check");

  await pat.go("/dashboard/link-record");
  await pat.page.locator("summary").filter({ hasText: "Earlier entries" }).click();
  await pat.see(NOT_ADDED);
});

test("prescribing a medicine that matches an allergy needs a reason; the pharmacy sees it", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Prescribe a medicine");
  const box = doc.page.locator("[aria-label='Allergies and alerts']");
  await expect(box).toContainText(`${PENICILLINS}, severe`);
  await expect(box).toContainText("Needs an interpreter (Turkish)");

  await doc.page.selectOption("#rx-medicine", "amoxicillin-500");
  await doc.see("Allergy warning");
  await doc.click("Prescribe", "form[aria-label='Prescribe a medicine']");
  await doc.see("To prescribe it anyway, write why.");
  await doc.page.fill("#rx-allergy-reason", OVERRIDE);
  await doc.click("Prescribe", "form[aria-label='Prescribe a medicine']");
  await doc.see("Prescription sent to the pharmacy");
  await doc.see(`Prescribed anyway because: ${OVERRIDE}`);
  expect(await value(`select "allergyOverride" from prescriptions where "patientId" = $1 and "medicineCode" = 'amoxicillin-500'`, [pid])).toBe(OVERRIDE);

  // A typed-in allergy that names the medicine counts too.
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Prescribe a medicine");
  await doc.page.selectOption("#rx-medicine", "ibuprofen-400");
  await doc.see("Allergy warning: Ibuprofen tablets, moderate");
  await doc.page.selectOption("#rx-medicine", "metformin-500");
  await doc.dontSee("Allergy warning");
  await doc.page.selectOption("#rx-repeats", "1");
  await doc.click("Prescribe", "form[aria-label='Prescribe a medicine']");
  await doc.see("Prescription sent to the pharmacy");

  await pharm.go(`/dashboard/rx-queue/${await openFill("amoxicillin-500")}`);
  await pharm.see("Allergies on the record");
  await pharm.see(`${PENICILLINS}, severe`);
  await pharm.see(`Prescribed anyway because: ${OVERRIDE}`);

  await pat.go("/dashboard/prescriptions");
  await pat.see("Amoxicillin 500 mg");
  await pat.dontSee(OVERRIDE);
});

test("an allergy added after prescribing: approving a repeat needs a reason too", async () => {
  await exec(`update prescription_fills set status = 'dispensed', "handledAt" = now() where id = $1`, [await openFill("metformin-500")]);
  await pat.go("/dashboard/prescriptions");
  await pat.page.locator("article").filter({ hasText: "Metformin" }).getByRole("button", { name: "Ask for a repeat" }).click();
  await pat.see("Repeat asked for. A doctor will look at it.");

  await nurse.go(`/dashboard/patients/${pid}`);
  await addAllergy(nurse, "other", { other: "Metformin" });
  await nurse.see("Allergy added");

  await doc.go("/dashboard/prescriptions");
  const request = doc.page.locator(`section[aria-label='Repeat request for ${NAME}']`);
  await expect(request).toContainText("Allergy on the record: Metformin");
  await request.getByRole("button", { name: "Approve repeat" }).click();
  await doc.see("To approve the repeat anyway, write why.");
  await request.locator("input[id^=rx-allergy-]").fill("Was nausea, not an allergy");
  await request.getByRole("button", { name: "Approve repeat" }).click();
  await doc.see("Repeat approved");
  expect(await value(`select "allergyOverride" from prescription_fills where id = $1`, [await openFill("metformin-500")])).toBe("Was nausea, not an allergy");
});

test("a doctor removes an allergy and ends an alert, with reasons; both stay in the history", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  const met = allergy(doc, "Metformin");
  await met.getByRole("button", { name: "Remove…" }).click();
  await met.locator("input[id^=al-close-]").fill("Was a side effect (stomach)");
  await met.getByRole("button", { name: "Remove it" }).click();
  await doc.see("Allergy removed");

  const alert = doc.page.locator(`li[aria-label="Alert: Needs an interpreter"]`);
  await alert.getByRole("button", { name: "End alert…" }).click();
  await alert.getByRole("button", { name: "End the alert" }).click();
  await doc.see("Alert ended");

  await doc.go(`/dashboard/patients/${pid}`);
  await doc.page.locator("summary").filter({ hasText: "Earlier entries" }).click();
  await doc.see("Was a side effect (stomach)");
  await expect(exec(`update allergies set status = 'confirmed' where id = $1`, [await allergyId({ other: "Metformin" })])).rejects.toThrow(/not allowed/);
  await expect(exec(`update patient_alerts set "endedAt" = null where "patientId" = $1`, [pid])).rejects.toThrow(/cannot be changed/);
});

test("data download has allergies, alerts and the last check", async () => {
  const res = await pat.fetch("/api/account/export");
  expect(res.status).toBe(200);
  const data = JSON.parse(Buffer.from(res.bytes).toString("utf8")) as {
    allergiesAndAlerts: { allergies: { allergy: string; status: string; reason?: string }[]; alerts: { alert: string; ended?: string }[]; lastChecked: string | null };
  };
  const { allergies, alerts, lastChecked } = data.allergiesAndAlerts;
  expect(allergies.map((a) => a.allergy).sort()).toEqual(["Ibuprofen tablets", "Metformin", PENICILLINS, "Peanuts"].sort());
  expect(allergies.find((a) => a.allergy === "Peanuts")?.reason).toBe(NOT_ADDED);
  expect(alerts).toHaveLength(1);
  expect(alerts[0]?.ended).toBeTruthy();
  expect(lastChecked).toBeTruthy();
});

test("audit trail: every step, ids only", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" = $1 and (action like 'allergy.%' or action like 'alert.%')`, [pid]);
  for (const a of ["allergy.added", "allergy.reported", "allergy.confirmed", "allergy.not_confirmed", "allergy.removed", "allergy.checked", "alert.added", "alert.ended"]) expect(actions).toContain(a);
  expect(
    await count(
      `select count(*) from audit_events where "targetId" = $1 and (details::text ilike '%penicillin%' or details::text ilike '%peanut%' or details::text ilike '%turkish%' or details::text ilike '%metformin%' or details::text ilike $2)`,
      [pid, `%${run}%`],
    ),
  ).toBe(0);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
