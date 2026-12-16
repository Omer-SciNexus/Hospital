/**
 * Vital signs: doctors and nurses record sets, the app works out NEWS2, a raised score waits on
 * the review list until a doctor marks it as seen, a wrong set is marked as entered in error.
 * Patients and family members see the values but not the score. Nothing is deleted or changed
 * (also in the database). Audit events hold ids only.
 */
import { expect, test } from "@playwright/test";
import { Devices, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, userId, value } from "./support/db";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("rory", "Rory Desk", "reception", "", run);
const DOC = staffPerson("vera", "Dr Vera Pulse", "doctor", "cardiology", run);
const NURSE = staffPerson("nina", "Nina Chart", "nurse", "cardiology", run);
const PAT = patientPerson("otto", "Otto Beat", run);
const FAM = patientPerson("olga", "Olga Beat", run);
const RECORD = { given: "Otto", family: `Beat${run}`, birth: "1951-07-03" };
const NAME = `${RECORD.given} ${RECORD.family}`;
const NOTE = `After the walk ${run}`;
const REVIEW = `Seen, antibiotics started ${run}`;
const WRONG = `Wrong patient ${run}`;

let devices: Devices;
let rec: Device, doc: Device, nurse: Device, pat: Device, fam: Device;
let pid = "";
let accessId = "";

type Values = Partial<Record<"resp" | "spo2" | "sys" | "dia" | "pulse" | "temp" | "weight" | "pain" | "note" | "time", string>> & { acvpu?: string; oxygen?: boolean; day?: string };

async function fill(d: Device, v: Values) {
  await d.go(`/dashboard/patients/${pid}`);
  await d.click("Record vital signs");
  for (const key of ["resp", "spo2", "sys", "dia", "pulse", "temp", "weight", "pain", "note", "time"] as const) {
    if (v[key] !== undefined) await d.page.fill(`#vs-${key}`, v[key]!);
  }
  if (v.acvpu) await d.page.selectOption("#vs-acvpu", v.acvpu);
  if (v.oxygen) await d.page.check("#vs-oxygen");
  if (v.day) await d.page.selectOption("#vs-day", v.day);
}

const save = (d: Device) => d.click("Save vital signs", "form[aria-label='Record vital signs']");
const newest = () => value(`select id from vital_signs where "patientId" = $1 order by "createdAt" desc limit 1`, [pid]);
const setItem = (d: Device) => d.page.locator(`ul[aria-label="Vital signs"] > li`);

/** Hospital (Berlin) day and HH:MM of a moment. */
function berlin(at: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: reception, a Cardiology doctor and nurse, a patient and a family member who may only see", async () => {
  rec = await devices.staff(REC);
  doc = await devices.staff(DOC);
  nurse = await devices.staff(NURSE);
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

  // Family access itself is tested in family.spec.ts.
  accessId = await value(
    `insert into family_access (id, "patientId", "userId", level, relation, "grantedBy", "inviteEmail", "acceptedAt")
     values (gen_random_uuid(), $1, $2, 'view', 'child', 'patient', $3, now()) returning id`,
    [pid, await userId(FAM.email), FAM.email],
  );
});

test("the form refuses typing mistakes; a set without every value has no score", async () => {
  await fill(nurse, { pulse: "720" });
  await save(nurse);
  await nurse.see("Pulse must be between 20 and 300");
  await nurse.page.fill("#vs-pulse", "");
  await nurse.page.fill("#vs-sys", "80");
  await nurse.page.fill("#vs-dia", "120");
  await save(nurse);
  await nurse.see("The bottom blood pressure number must be lower than the top one");
  await nurse.page.fill("#vs-sys", "");
  await nurse.page.fill("#vs-dia", "");
  await save(nurse);
  await nurse.see("Please type at least one value");

  await nurse.page.fill("#vs-weight", "81.4");
  // An hour from now is in the future (skipped late in the evening, when it is tomorrow).
  const later = berlin(new Date(Date.now() + 60 * 60_000));
  if (later.day === berlin(new Date()).day) {
    await nurse.page.fill("#vs-time", later.time);
    await save(nurse);
    await nurse.see("The time is in the future");
    await nurse.page.fill("#vs-time", "");
  }
  await nurse.see("No NEWS2 score yet");
  await save(nurse);
  await nurse.see("Vital signs saved");
  await nurse.see("No NEWS2 (not all values)");
  await nurse.see("81.4 kg");
});

test("a normal full set, measured 30 minutes ago: NEWS2 0 while typing and after saving", async () => {
  const earlier = new Date(Date.now() - 30 * 60_000);
  const at = berlin(earlier);
  await fill(nurse, {
    resp: "16",
    spo2: "97",
    sys: "128",
    dia: "79",
    pulse: "72",
    acvpu: "A",
    temp: "36,8",
    pain: "2",
    note: NOTE,
    time: at.time,
    day: at.day === berlin(new Date()).day ? "today" : "yesterday",
  });
  await nurse.see("NEWS2 0 · Low.");
  await save(nurse);
  await nurse.see("Vital signs saved");
  await nurse.see("NEWS2 0 · Low");
  await nurse.see(`Note: ${NOTE}`);
  await nurse.see(`By ${NURSE.name} (nurse)`);
  const measured = Number(await value(`select (extract(epoch from "measuredAt") * 1000)::bigint::text from vital_signs where id = $1`, [await newest()]));
  expect(Math.abs(measured - earlier.getTime())).toBeLessThan(90_000);
  await nurse.dontSee("Needs review by a doctor");
});

test("a high score: the nurse is told to call, the record and the patients lists show it", async () => {
  await fill(nurse, { resp: "26", spo2: "90", oxygen: true, sys: "95", dia: "60", pulse: "125", acvpu: "C", temp: "39.5" });
  await nurse.see("NEWS2 17 · High. Emergency: call the doctor or the emergency team now.");
  await save(nurse);
  await nurse.see("NEWS2 17: Emergency: call the doctor or the emergency team now. The list does not replace a call.");
  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.see("Needs review by a doctor: NEWS2 17 (High)");
  await nurse.see("Waiting for a doctor");
  await expect(nurse.page.locator("button", { hasText: "I have seen the patient" })).toHaveCount(0);
  await expect(setItem(nurse).first()).toContainText("Needs review");

  for (const d of [nurse, doc]) {
    await d.go("/dashboard/patients");
    const list = d.page.locator(`ul[aria-label="Warning scores to review (NEWS2)"]`);
    await expect(list).toContainText(NAME);
    await expect(list).toContainText("NEWS2 17 · High");
  }
  await doc.go("/dashboard");
  await doc.see("waiting for a doctor");
  // Staff record vital signs on the record; /dashboard/vitals is the patients' page.
  await doc.go("/dashboard/vitals");
  await doc.waitPath("/dashboard/patients");
});

test("patients and family members see the values and charts, never the score", async () => {
  await pat.go("/dashboard");
  await pat.see("My vital signs");
  await pat.go("/dashboard/vitals");
  await pat.see("My vital signs");
  await pat.see("125/min");
  await pat.see("128/79 mmHg");
  await pat.see("36.8 °C");
  await pat.see(`Note: ${NOTE}`);
  await expect(pat.page.locator(`[role="img"][aria-label^="Pulse"]`)).toHaveCount(1);
  for (const word of ["NEWS2", "Needs review", "Low-medium"]) await pat.dontSee(word);

  await fam.go(`/dashboard/family/${accessId}`);
  await fam.see("Vital signs");
  await fam.see("125/min");
  await fam.dontSee("NEWS2");
  await expect(fam.page.locator("button", { hasText: "Record vital signs" })).toHaveCount(0);
});

test("a doctor marks the score as seen; it leaves the lists; only once", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.see("Needs review by a doctor");
  await doc.page.fill("#vs-review-note", REVIEW);
  await doc.click("I have seen the patient");
  await doc.see("Marked as seen");
  await doc.see(`Seen by ${DOC.name}`);
  await doc.see(REVIEW);
  await doc.dontSee("Needs review by a doctor");
  await doc.go("/dashboard/patients");
  await expect(doc.page.locator(`ul[aria-label="Warning scores to review (NEWS2)"]`, { hasText: NAME })).toHaveCount(0);

  const id = await value(`select id from vital_signs where "patientId" = $1 and news2 = 17`, [pid]);
  await expect(exec(`update vital_signs set "reviewedAt" = now(), "reviewNote" = 'again' where id = $1`, [id])).rejects.toThrow(/cannot be changed/);
});

test("one value scoring 3 puts the patient on the list; entered in error takes it off and keeps it crossed out", async () => {
  await fill(nurse, { resp: "16", spo2: "97", sys: "128", dia: "79", pulse: "72", acvpu: "V", temp: "36.8" });
  await nurse.see("NEWS2 3 · Low-medium");
  await save(nurse);
  await nurse.see("Vital signs saved");
  await nurse.see("NEWS2 3: A doctor should see the patient soon. The list does not replace a call.");
  await nurse.go("/dashboard/patients");
  await expect(nurse.page.locator(`ul[aria-label="Warning scores to review (NEWS2)"]`)).toContainText("NEWS2 3");

  await nurse.go(`/dashboard/patients/${pid}`);
  const first = setItem(nurse).first();
  await first.locator("button", { hasText: "Entered in error…" }).click();
  await first.locator("button", { hasText: "Mark as entered in error" }).click();
  await nurse.see("Please write why this set is wrong");
  await first.locator("input").fill(WRONG);
  await first.locator("button", { hasText: "Mark as entered in error" }).click();
  await nurse.see("Marked as entered in error");
  await nurse.go(`/dashboard/patients/${pid}`);
  await expect(setItem(nurse).first()).toContainText("Entered in error");
  await expect(setItem(nurse).first()).toContainText(WRONG);
  await nurse.dontSee("Needs review by a doctor");
  await nurse.go("/dashboard/patients");
  await expect(nurse.page.locator(`ul[aria-label="Warning scores to review (NEWS2)"]`, { hasText: NAME })).toHaveCount(0);

  await pat.go("/dashboard/vitals");
  await pat.see("Entered in error");
  await pat.see(WRONG);
});

test("the database keeps every set as it is", async () => {
  const id = await newest();
  await expect(exec(`update vital_signs set pulse = 60 where id = $1`, [id])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`delete from vital_signs where id = $1`, [id])).rejects.toThrow(/cannot be deleted/);
  await expect(exec(`update vital_signs set status = 'valid', "errorAt" = null, "errorReason" = '' where id = $1`, [id])).rejects.toThrow(/cannot be changed/);
  const insert = (cols: string, vals: string) => exec(`insert into vital_signs (id, "patientId", "measuredAt", "recordedRole", ${cols}) values (gen_random_uuid(), $1, now(), 'nurse', ${vals})`, [pid]);
  // A complete set needs its score, and the band must follow the score.
  await expect(insert(`"respRate", spo2, systolic, diastolic, pulse, consciousness, temperature`, `16, 97, 128, 79, 72, 'A', 36.8`)).rejects.toThrow(/vital_signs_values_valid/);
  await expect(insert(`"respRate", spo2, systolic, diastolic, pulse, consciousness, temperature, news2, "news2Band"`, `16, 97, 128, 79, 72, 'A', 36.8, 9, 'low'`)).rejects.toThrow(/vital_signs_values_valid/);
  await expect(insert(`pulse`, `999`)).rejects.toThrow(/vital_signs_values_valid/);
  await expect(insert(`pulse, status, "errorAt", "errorReason"`, `72, 'entered_in_error', now(), 'x'`)).rejects.toThrow(/valid and not reviewed/);
  // Only sets that need review can be marked as seen.
  const normal = await value(`select id from vital_signs where "patientId" = $1 and news2 = 0`, [pid]);
  await expect(exec(`update vital_signs set "reviewedAt" = now() where id = $1`, [normal])).rejects.toThrow(/vital_signs_values_valid/);
});

test("data download has the vital signs without the score", async () => {
  const res = await pat.fetch("/api/account/export");
  expect(res.status).toBe(200);
  const text = Buffer.from(res.bytes).toString("utf8");
  const data = JSON.parse(text) as { vitalSigns: { pulsePerMinute?: number; weightKg?: number; note?: string; enteredInError?: { reason: string } }[] };
  expect(data.vitalSigns).toHaveLength(4);
  expect(data.vitalSigns.some((v) => v.weightKg === 81.4)).toBe(true);
  expect(data.vitalSigns.some((v) => v.note === NOTE)).toBe(true);
  expect(data.vitalSigns.some((v) => v.enteredInError?.reason === WRONG)).toBe(true);
  expect(text).not.toMatch(/news2|"band"|reviewNote/i);
  expect(text).not.toContain(REVIEW);
});

test("audit trail: every step, ids only", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" = $1 and action like 'vitals.%'`, [pid]);
  for (const a of ["vitals.recorded", "vitals.entered_in_error", "vitals.reviewed"]) expect(actions).toContain(a);
  expect(await count(`select count(*) from audit_events where "targetId" = $1 and action like 'vitals.%' and (details::text ilike $2 or details::text ~ '"(pulse|news2|spo2)"')`, [pid, `%${run}%`])).toBe(0);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
