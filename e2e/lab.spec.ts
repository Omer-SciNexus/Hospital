/**
 * Lab tests and results: doctors and nurses order, the lab (its own role) enters values,
 * only doctors release them, the patient sees values only after release (emails never carry
 * them), finished and released results never change (also in the database), cancelling,
 * release after 7 days, data download, "who opened my record", audit trail.
 */
import { expect, test } from "@playwright/test";
import { Devices, npmScript, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, value } from "./support/db";
import { mailCount, mailText, waitMail } from "./support/mail";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("rita", "Rita Desk", "reception", "", run);
const DOC = staffPerson("lena", "Dr Lena Heart", "doctor", "cardiology", run);
const NURSE = staffPerson("nils", "Nils Ward", "nurse", "cardiology", run);
const LAB = staffPerson("lars", "Lars Bench", "lab", "", run);
const PHARM = staffPerson("pam", "Pam Pills", "pharmacist", "", run);
const OUTSIDER = staffPerson("oleg", "Dr Oleg Brain", "doctor", "neurology", run);
const PAT = patientPerson("lia", "Lia Labs", run);
const RECORD = { given: "Lia", family: `Labs${run}`, birth: "1979-11-23" };
const NAME = `${RECORD.given} ${RECORD.family}`;
const COMMENT = `Your sugar is a little high ${run}. We talk about it at your next visit.`;

let devices: Devices;
let rec: Device, doc: Device, nurse: Device, lab: Device, pharm: Device, outsider: Device, pat: Device;
let pid = "";
let cbcOrder = "";

const orderWith = (test: string) => value(`select id from lab_orders where "patientId" = $1 and $2 = any(tests) order by "createdAt" desc limit 1`, [pid, test]);

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: reception, a Cardiology doctor and nurse, lab, pharmacy, a neurologist, a linked patient", async () => {
  rec = await devices.staff(REC);
  doc = await devices.staff(DOC);
  nurse = await devices.staff(NURSE);
  lab = await devices.staff(LAB);
  pharm = await devices.staff(PHARM);
  outsider = await devices.staff(OUTSIDER);
  pat = await devices.patient(PAT);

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
  await pat.go("/dashboard/results");
  await pat.see("No lab results yet");
});

test("menus: lab staff get the lab queue; pharmacists and the patient do not", async () => {
  await lab.go("/dashboard");
  await lab.see("Lab queue");
  await pharm.go("/dashboard/lab-queue");
  await pharm.seeNotFound();
  await pat.go("/dashboard/lab-queue");
  await pat.seeNotFound();
  await nurse.go("/dashboard");
  await nurse.see("Lab results");
});

test("the nurse and the doctor order tests; the lab sees urgent ones first", async () => {
  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.click("Order lab tests");
  await nurse.click("Send to the lab");
  await nurse.see("Choose at least one test");
  await nurse.page.check("input[name=lab-test][value=cbc]");
  await nurse.page.check("input[name=lab-test][value=glucose]");
  await nurse.page.fill("#lo-note", "Fasting since 8 pm");
  await nurse.click("Send to the lab");
  await nurse.see("Lab tests ordered");
  await nurse.see("Waiting for the lab");
  cbcOrder = await orderWith("cbc");

  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Order lab tests");
  await doc.page.check("input[name=lab-test][value=crp]");
  await doc.page.getByLabel("Urgent", { exact: true }).check();
  await doc.click("Send to the lab");
  await doc.see("Lab tests ordered");

  await lab.go("/dashboard/lab-queue");
  await lab.see(NAME);
  // Earlier test runs may have left orders in the queue: look at this patient's rows only.
  const rows = lab.page.locator("ul[aria-label='Waiting lab orders'] > li").filter({ hasText: NAME });
  await expect(rows).toHaveCount(2);
  await expect(rows.first(), "urgent first").toContainText("CRP");
  await expect(rows.first()).toContainText("Urgent");
  await expect(rows.nth(1)).toContainText("Full blood count");

  await pat.go("/dashboard/results");
  await pat.see("Waiting for the lab");
  await pat.see("Full blood count, Fasting glucose");
});

test("the lab saves part of the values, cannot finish with values missing, then finishes", async () => {
  await lab.go(`/dashboard/lab-queue/${cbcOrder}`);
  await lab.see(NAME);
  await lab.see("Fasting since 8 pm");
  await lab.page.fill("#lv-hb", "13.5");
  await lab.page.fill("#lv-wbc", "lots");
  await lab.click("Save");
  await lab.see("White blood cells: Use a number");
  await lab.page.fill("#lv-wbc", "12.4");
  await lab.click("Save");
  await lab.see("Values saved");
  expect(await count(`select count(*) from lab_results where "orderId" = $1`, [cbcOrder])).toBe(2);

  await lab.click("Finish and send to the doctor");
  await lab.see("Missing: Platelets, Glucose (fasting)");
  await lab.page.fill("#lv-plt", "250");
  await lab.page.fill("#lv-glu", "6,1");
  await lab.click("Finish and send to the doctor");
  await lab.see("Sent to the doctor");
  await lab.see("Result ready, not yet released");

  expect(await value(`select status from lab_orders where id = $1`, [cbcOrder])).toBe("resulted");
  expect(await value(`select string_agg("analyteCode" || '=' || flag, ',' order by "analyteCode") from lab_results where "orderId" = $1`, [cbcOrder])).toBe(
    "glu=high,hb=normal,plt=normal,wbc=high",
  );
  await expect(exec(`update lab_results set value = 1 where "orderId" = $1`, [cbcOrder])).rejects.toThrow(/cannot change/);
  await expect(exec(`delete from lab_orders where id = $1`, [cbcOrder])).rejects.toThrow(/cannot be deleted/);

  // The nurse who ordered gets an email, without the patient's name or any value.
  await waitMail(NURSE.email, "ready for review");
  const mail = await mailText(NURSE.email, "ready for review");
  for (const secret of [RECORD.family, "12.4", "Glucose"]) expect(mail).not.toContain(secret);

  await pat.go("/dashboard/results");
  await pat.see("Being checked by your doctor");
  await pat.dontSee("12.4");
});

test("nurses see the values but only doctors release; the patient's email has no values", async () => {
  await nurse.go("/dashboard/results");
  await nurse.see(NAME);
  await nurse.see("12.4");
  await nurse.dontSee("Release to the patient");

  await doc.go("/dashboard/results");
  await doc.see(NAME);
  await doc.see("2 outside the normal range");
  await doc.page.fill(`#lr-comment-${cbcOrder}`, COMMENT);
  await doc.click("Release to the patient", `section[aria-label='Result for ${NAME}']`);
  await doc.see("Result released to the patient");

  await waitMail(PAT.email, "A new lab result");
  const mail = await mailText(PAT.email, "A new lab result");
  for (const secret of ["12.4", "6.1", "Glucose", "sugar"]) expect(mail).not.toContain(secret);

  await pat.go("/dashboard/results");
  await pat.see("12.4");
  await pat.see("High");
  await pat.see(COMMENT);
  await pat.see(`Comment from ${DOC.name}`);
  await expect(exec(`update lab_orders set "releaseComment" = 'changed' where id = $1`, [cbcOrder])).rejects.toThrow(/cannot be changed/);
});

test("the lab cannot do a test; the doctor cancels an order; others cannot order", async () => {
  const crpOrder = await orderWith("crp");
  await lab.go(`/dashboard/lab-queue/${crpOrder}`);
  await lab.click("Cannot do this test");
  await lab.click("Cancel the order");
  await lab.see("Please give a short reason");
  await lab.page.fill("#lab-cancel-reason", "The sample was clotted");
  await lab.click("Cancel the order");
  await lab.see("Order cancelled");

  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Order lab tests");
  await doc.page.check("input[name=lab-test][value=tsh]");
  await doc.click("Send to the lab");
  await doc.see("Lab tests ordered");
  await doc.click("Cancel order");
  await doc.page.fill("form[aria-label='Cancel the lab order'] input", "Ordered by mistake");
  await doc.click("Cancel order", "form[aria-label='Cancel the lab order']");
  await doc.see("Lab order cancelled");
  expect(await count(`select count(*) from lab_orders where "patientId" = $1 and status = 'cancelled'`, [pid])).toBe(2);

  await pat.go("/dashboard/results");
  await pat.see("The sample was clotted");
  await pat.see("Ordered by mistake");

  await outsider.go(`/dashboard/patients/${pid}`);
  await outsider.see("You do not have access to this record");
  await outsider.dontSee("Order lab tests");
});

test("a result nobody released is shown to the patient after 7 days", async () => {
  const id = await value(
    `insert into lab_orders (id, "patientId", tests, "orderedById", "orderedRole", department, "createdAt")
     values (gen_random_uuid(), $1, '{tsh}', (select id from users where email = $2), 'doctor', 'cardiology', now() - interval '9 days') returning id`,
    [pid, DOC.email],
  );
  await exec(`insert into lab_results (id, "orderId", "testCode", "analyteCode", value, unit, "refLow", "refHigh", flag, "updatedAt") values (gen_random_uuid(), $1, 'tsh', 'tsh', 2.1, 'mIU/L', 0.4, 4, 'normal', now())`, [id]);
  await exec(`update lab_orders set status = 'resulted', "resultedAt" = now() - interval '8 days' where id = $1`, [id]);
  const before = await mailCount(PAT.email, "A new lab result");

  npmScript("data:housekeeping");
  expect(await value(`select status || ',' || "autoReleased" from lab_orders where id = $1`, [id])).toBe("released,true");
  await waitMail(PAT.email, "A new lab result", before + 1);
  await pat.go("/dashboard/results");
  await pat.see("after the waiting time");
});

test("data download, and the lab's look shows in who opened my record", async () => {
  await pat.go("/dashboard/privacy");
  await pat.see("A lab test ordered for you");
  const res = await pat.fetch("/api/account/export");
  expect(res.status).toBe(200);
  const data = JSON.parse(Buffer.from(res.bytes).toString("utf8")) as { labResults: { status: string; comment?: string; values: { name: string; value: string; mark: string }[] }[] };
  const released = data.labResults.find((o) => o.comment === COMMENT);
  expect(released?.values.find((v) => v.name === "White blood cells")).toMatchObject({ value: "12.4", mark: "high" });
  expect(data.labResults.filter((o) => o.status === "cancelled")).toHaveLength(2);
});

test("audit trail: every step, never values, comments or reasons", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" = $1 and action like 'lab.%'`, [pid]);
  for (const a of ["lab.ordered", "lab.values_saved", "lab.resulted", "lab.released", "lab.cancelled"]) expect(actions).toContain(a);
  expect(await count(`select count(*) from audit_events where "targetId" = $1 and (details::text ilike '%12.4%' or details::text ilike '%clotted%' or details::text ilike '%mistake%' or details::text ilike $2)`, [pid, `%${run}%`])).toBe(0);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
