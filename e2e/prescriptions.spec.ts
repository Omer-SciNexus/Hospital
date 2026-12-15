/**
 * Prescriptions: only doctors prescribe (from a fixed list), the hospital pharmacy hands out
 * (or cannot, with a reason), patients and family members who may act ask for repeats, a
 * doctor approves or declines, stopping a medicine. What was prescribed never changes and
 * repeats never go over the allowance (also in the database). Emails never name the medicine.
 */
import { expect, test } from "@playwright/test";
import { Devices, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, userId, value } from "./support/db";
import { mailCount, mailText, waitMail } from "./support/mail";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("ria", "Ria Desk", "reception", "", run);
const DOC = staffPerson("max", "Dr Max Beat", "doctor", "cardiology", run);
const NURSE = staffPerson("nora", "Nora Ward", "nurse", "cardiology", run);
const PHARM = staffPerson("phil", "Phil Counter", "pharmacist", "", run);
const OUTSIDER = staffPerson("olaf", "Dr Olaf Nerve", "doctor", "neurology", run);
const PAT = patientPerson("ruth", "Ruth Meds", run);
const FAM = patientPerson("finn", "Finn Meds", run);
const RECORD = { given: "Ruth", family: `Meds${run}`, birth: "1951-06-30" };
const NAME = `${RECORD.given} ${RECORD.family}`;
const DECLINE = `Please book a check-up first ${run}`;

let devices: Devices;
let rec: Device, doc: Device, nurse: Device, pharm: Device, outsider: Device, pat: Device, fam: Device;
let pid = "";
let accessId = "";

const rxId = (medicine: string) => value(`select id from prescriptions where "patientId" = $1 and "medicineCode" = $2 order by "createdAt" desc limit 1`, [pid, medicine]);
const openFill = (medicine: string) =>
  value(`select f.id from prescription_fills f join prescriptions p on p.id = f."prescriptionId" where p."patientId" = $1 and p."medicineCode" = $2 and f.status = 'to_dispense'`, [pid, medicine]);
const card = (d: Device, medicine: string) => d.page.locator("article").filter({ hasText: medicine });

async function prescribe(medicine: string, repeats: string, extra: { reason?: string; note?: string } = {}) {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Prescribe a medicine");
  await doc.page.selectOption("#rx-medicine", medicine);
  await doc.page.selectOption("#rx-repeats", repeats);
  if (extra.reason) await doc.page.fill("#rx-reason", extra.reason);
  if (extra.note) await doc.page.fill("#rx-note", extra.note);
  await doc.click("Prescribe", "form[aria-label='Prescribe a medicine']");
  await doc.see("Prescription sent to the pharmacy");
}

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: reception, a Cardiology doctor and nurse, pharmacy, a neurologist, a patient and a family member", async () => {
  rec = await devices.staff(REC);
  doc = await devices.staff(DOC);
  nurse = await devices.staff(NURSE);
  pharm = await devices.staff(PHARM);
  outsider = await devices.staff(OUTSIDER);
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
  await rec.see("since");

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

test("menus and who may prescribe", async () => {
  await pharm.go("/dashboard");
  await pharm.see("Pharmacy queue");
  await pat.go("/dashboard/rx-queue");
  await pat.seeNotFound();
  await pat.go("/dashboard/prescriptions");
  await pat.see("No medicines yet");
  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.see("Medicines");
  await nurse.dontSee("Prescribe a medicine");
  await outsider.go(`/dashboard/patients/${pid}`);
  await outsider.see("You do not have access to this record");
});

test("the doctor prescribes from the list; the usual dose is filled in; what was prescribed never changes", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Prescribe a medicine");
  await doc.click("Prescribe", "form[aria-label='Prescribe a medicine']");
  await doc.see("Choose a medicine");
  await doc.page.selectOption("#rx-medicine", "amlodipine-5");
  await expect(doc.page.locator("#rx-dose")).toHaveValue("1 tablet once a day");
  await expect(doc.page.locator("#rx-quantity")).toHaveValue("30");
  await doc.page.fill("#rx-quantity", "0");
  await doc.click("Prescribe", "form[aria-label='Prescribe a medicine']");
  await doc.see("The amount is at least 1");
  await doc.page.fill("#rx-quantity", "30");
  await doc.page.selectOption("#rx-repeats", "1");
  await doc.page.fill("#rx-reason", "blood pressure");
  await doc.page.fill("#rx-note", "Prefers small packs");
  await doc.click("Prescribe", "form[aria-label='Prescribe a medicine']");
  await doc.see("Prescription sent to the pharmacy");
  await prescribe("amoxicillin-500", "0");

  expect(await count(`select count(*) from prescription_fills f join prescriptions p on p.id = f."prescriptionId" where p."patientId" = $1 and f.status = 'to_dispense'`, [pid])).toBe(2);
  const amlo = await rxId("amlodipine-5");
  await expect(exec(`update prescriptions set dose = '10 tablets' where id = $1`, [amlo])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`insert into prescription_fills (id, "prescriptionId", kind, status) values (gen_random_uuid(), $1, 'first', 'to_dispense')`, [amlo])).rejects.toThrow(/open hand-out/);
  await expect(exec(`delete from prescriptions where id = $1`, [amlo])).rejects.toThrow(/cannot be deleted/);

  await pat.go("/dashboard/prescriptions");
  await pat.see("Amlodipine 5 mg");
  await pat.see("For: blood pressure");
  await pat.see("Ready to collect at the hospital pharmacy");
  await pat.see("A hand-out is already open");
  await pat.dontSee("Prefers small packs");
});

test("the pharmacy hands out one medicine and cannot hand out the other", async () => {
  await pharm.go("/dashboard/rx-queue");
  const rows = pharm.page.locator("ul[aria-label='To hand out'] > li").filter({ hasText: NAME });
  await expect(rows).toHaveCount(2);

  await pharm.go(`/dashboard/rx-queue/${await openFill("amlodipine-5")}`);
  await pharm.see(NAME);
  await pharm.see("Prefers small packs");
  await pharm.click("Handed out");
  await pharm.see("Marked as handed out");
  await pharm.see("This hand-out is finished");

  await pharm.go(`/dashboard/rx-queue/${await openFill("amoxicillin-500")}`);
  await pharm.click("Cannot hand out");
  await pharm.click("Not handed out");
  await pharm.see("Please give a short reason");
  await pharm.page.fill("#ho-reason", "Not in stock until Monday");
  await pharm.click("Not handed out");
  await pharm.see("Marked as not handed out");

  await pat.go("/dashboard/prescriptions");
  await pat.see("Not in stock until Monday");
});

test("the patient asks for a repeat; one request at a time; a doctor approves; then none are left", async () => {
  const before = await mailCount(DOC.email, "asked for a repeat");
  await pat.go("/dashboard/prescriptions");
  await card(pat, "Amlodipine").getByRole("button", { name: "Ask for a repeat" }).click();
  await pat.see("Repeat asked for. A doctor will look at it.");
  await pat.see("Repeat asked for, waiting for a doctor");
  const amlo = await rxId("amlodipine-5");
  await expect(exec(`insert into prescription_fills (id, "prescriptionId", kind, status) values (gen_random_uuid(), $1, 'repeat', 'requested')`, [amlo])).rejects.toThrow(/open hand-out/);

  await waitMail(DOC.email, "asked for a repeat", before + 1);
  const mail = await mailText(DOC.email, "asked for a repeat");
  for (const secret of [RECORD.family, "Amlodipine"]) expect(mail).not.toContain(secret);

  await nurse.go("/dashboard/prescriptions");
  await nurse.see(NAME);
  await nurse.dontSee("Approve repeat");

  await doc.go("/dashboard/prescriptions");
  await doc.page.locator(`section[aria-label='Repeat request for ${NAME}']`).getByRole("button", { name: "Approve repeat" }).click();
  await doc.see("Repeat approved");
  await waitMail(PAT.email, "repeat prescription is approved");
  expect(await mailText(PAT.email, "repeat prescription is approved")).not.toContain("Amlodipine");

  await pharm.go(`/dashboard/rx-queue/${await openFill("amlodipine-5")}`);
  await pharm.see("REPEAT HAND-OUT");
  await pharm.click("Handed out");
  await pharm.see("Marked as handed out");

  await pat.go("/dashboard/prescriptions");
  await pat.see("0 of 1 left");
  await pat.see("No repeats left. Please book a visit.");
  await expect(exec(`insert into prescription_fills (id, "prescriptionId", kind, status) values (gen_random_uuid(), $1, 'repeat', 'requested')`, [amlo])).rejects.toThrow(/No repeats left/);
});

test("a family member who may act asks for a repeat; the doctor declines with a reason", async () => {
  await prescribe("bisoprolol-5", "2");
  await exec(`update prescription_fills set status = 'dispensed', "handledAt" = now() where id = $1`, [await openFill("bisoprolol-5")]);

  await fam.go(`/dashboard/family/${accessId}`);
  await fam.see("Bisoprolol 5 mg");
  await card(fam, "Bisoprolol").getByRole("button", { name: "Ask for a repeat" }).click();
  await fam.see("Repeat asked for. A doctor will look at it.");
  expect(await value(`select "requestedRole" from prescription_fills where "prescriptionId" = $1 and kind = 'repeat'`, [await rxId("bisoprolol-5")])).toBe("family");

  await doc.go(`/dashboard/patients/${pid}`);
  await doc.see(`${FAM.name} (family member)`);
  const bis = card(doc, "Bisoprolol");
  await bis.getByRole("button", { name: "Decline…" }).click();
  await bis.getByRole("button", { name: "Decline repeat" }).click();
  await doc.see("Please tell the patient why");
  await bis.locator("input[id^=rx-decline-]").fill(DECLINE);
  await bis.getByRole("button", { name: "Decline repeat" }).click();
  await doc.see("Repeat declined");

  await waitMail(FAM.email, "About your repeat prescription");
  await waitMail(PAT.email, "About your repeat prescription");
  await pat.go("/dashboard/prescriptions");
  await pat.see(DECLINE);
});

test("the doctor stops a medicine with a reason; a stopped one stays as it is", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  const bis = card(doc, "Bisoprolol");
  await bis.getByRole("button", { name: "Stop this medicine" }).click();
  await bis.getByRole("button", { name: "Stop the medicine" }).click();
  await doc.see("Please give a short reason for stopping");
  await bis.locator("input[id^=rx-stop-]").fill("Heart rate too low");
  await bis.getByRole("button", { name: "Stop the medicine" }).click();
  await doc.see("Medicine stopped");

  const id = await rxId("bisoprolol-5");
  expect(await value(`select status from prescriptions where id = $1`, [id])).toBe("stopped");
  await expect(exec(`update prescriptions set "stopReason" = 'other' where id = $1`, [id])).rejects.toThrow(/cannot be changed/);

  await pat.go("/dashboard/prescriptions");
  await pat.see("Heart rate too low");
  await pat.see("Stopped");
});

test("data download, and the pharmacy's look shows in who opened my record", async () => {
  await pat.go("/dashboard/privacy");
  await pat.see("A medicine prescribed for you (pharmacy)");
  const res = await pat.fetch("/api/account/export");
  expect(res.status).toBe(200);
  const data = JSON.parse(Buffer.from(res.bytes).toString("utf8")) as { medicines: { medicine: string; repeatsLeft: number; handOuts: { status: string }[] }[] };
  const amlo = data.medicines.find((m) => m.medicine === "Amlodipine 5 mg");
  expect(amlo?.repeatsLeft).toBe(0);
  expect(amlo?.handOuts.map((h) => h.status)).toEqual(["Handed out", "Handed out"]);
  expect(data.medicines).toHaveLength(3);
});

test("audit trail: every step, never the medicine or a reason", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" = $1 and action like 'rx.%'`, [pid]);
  for (const a of ["rx.prescribed", "rx.dispensed", "rx.not_dispensed", "rx.repeat_requested", "rx.repeat_approved", "rx.repeat_declined", "rx.stopped"]) expect(actions).toContain(a);
  expect(
    await count(
      `select count(*) from audit_events where "targetId" = $1 and (details::text ilike '%amlodipine%' or details::text ilike '%stock%' or details::text ilike '%heart rate%' or details::text ilike $2)`,
      [pid, `%${run}%`],
    ),
  ).toBe(0);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
