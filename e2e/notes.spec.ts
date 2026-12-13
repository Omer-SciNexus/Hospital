/**
 * Visit notes: drafts only the author sees, signing shares with the patient (with an email
 * that says nothing medical), signed notes never change (also in the database), dated
 * corrections, notes without a visit, who can read and write, data download, audit trail.
 */
import { expect, test } from "@playwright/test";
import { Devices, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, userId, value } from "./support/db";
import { mailCount, mailText, waitMail } from "./support/mail";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("rex", "Rex Desk", "reception", "", run);
const DOC = staffPerson("hana", "Dr Hana Pulse", "doctor", "cardiology", run);
const NURSE = staffPerson("noor", "Noor Care", "nurse", "cardiology,neurology", run);
const OUTSIDER = staffPerson("otto", "Dr Otto Nerve", "doctor", "neurology", run);
const PAT = patientPerson("pia", "Pia Notes", run);
const RECORD = { given: "Pia", family: `Notes${run}`, birth: "1984-03-02" };

const SUMMARY = `Chest pain when climbing stairs ${run}.`;
const DIAGNOSIS = "Stable angina";
const CORRECTION = "The dose is 5 mg once a day, not 50 mg.";
const NURSE_SUMMARY = `Phone call: blood pressure diary reviewed ${run}.`;

let devices: Devices;
let rec: Device, doc: Device, nurse: Device, outsider: Device, pat: Device;
let pid = "";
let visitId = "";

/** Waits until the page no longer shows this text (it refreshes after an action). */
const gone = (d: Device, text: string) => expect.poll(() => d.text(), { message: `${d.key} no longer sees "${text}"`, timeout: 30_000 }).not.toContain(text);

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: reception, a doctor and a nurse of Cardiology, a neurologist, a patient", async () => {
  rec = await devices.staff(REC);
  doc = await devices.staff(DOC);
  nurse = await devices.staff(NURSE);
  outsider = await devices.staff(OUTSIDER);
  pat = await devices.patient(PAT);

  await pat.go("/dashboard/records");
  await pat.see("Link your hospital record first");
});

test("reception registers and links the record, puts it under Cardiology; the visit is checked in", async () => {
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

  visitId = (await value(
    `insert into appointments (id, ref, "doctorId", "userId", "patientId", department, "startsAt", "endsAt", "bookedById", status, "checkedInAt")
     values (gen_random_uuid(), $1, $2, $3, $4, 'cardiology', now() - interval '1 hour', now() - interval '30 minutes', $3, 'checked_in', now() - interval '70 minutes')
     returning id`,
    [`NOTE${run}`, await userId(DOC.email), await userId(PAT.email), pid],
  ))!;

  await pat.go("/dashboard/records");
  await pat.see("No visit notes yet");
});

test("a draft is seen only by its author", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.see("No visit notes yet");
  await doc.click("Write a note");
  expect(await doc.page.inputValue("#note-visit"), "the doctor's own visit is chosen").toBe(visitId);
  await doc.page.fill("#note-summary", SUMMARY);
  await doc.page.fill("#note-diagnosis", DIAGNOSIS);
  await doc.click("Save draft");
  await doc.see("Draft saved");
  await doc.see("Draft, only you can see it");
  expect(await count(`select count(*) from visit_notes where "patientId" = $1 and "signedAt" is null`, [pid])).toBe(1);

  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.see("Visit notes");
  await nurse.dontSee(SUMMARY);
  await pat.go("/dashboard/records");
  await pat.see("No visit notes yet");
  await pat.dontSee(SUMMARY);
});

test("signing needs a summary, then shares the note with an email that says nothing medical", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Edit draft");
  await doc.page.fill("#note-summary", "");
  await doc.click("Sign and share");
  await doc.click("Yes, sign and share", "[role=dialog]");
  await doc.see("write a summary before you sign");
  await doc.click("Not yet", "[role=dialog]");

  await doc.page.fill("#note-summary", SUMMARY);
  await doc.page.fill("#note-treatment", "Medicine: 50 mg once a day.");
  await doc.page.fill("#note-nextSteps", "Exercise test in 2 weeks.");
  await doc.click("Sign and share");
  await doc.click("Yes, sign and share", "[role=dialog]");
  await doc.see("Note signed and shared with the patient");
  await gone(doc, "Draft, only you can see it");
  await doc.see("Signed ");

  await waitMail(PAT.email, "A new visit note");
  const mail = await mailText(PAT.email, "A new visit note");
  for (const secret of [SUMMARY, DIAGNOSIS, "Cardiology", DOC.name, "angina"]) expect(mail, `the email does not say "${secret}"`).not.toContain(secret);
  expect(mail).toContain("/dashboard/records");

  await pat.go("/dashboard/records");
  await pat.see(SUMMARY);
  await pat.see(DIAGNOSIS);
  await pat.see("Exercise test in 2 weeks.");
  await pat.see("Visit on");
  await pat.see(`${DOC.name} · Doctor · Cardiology`);
});

test("a signed note never changes: no edit button, and the database refuses it", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.dontSee("Edit draft");
  await doc.dontSee("Delete draft");
  await expect(exec(`update visit_notes set summary = 'changed' where "patientId" = $1`, [pid])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`delete from visit_notes where "patientId" = $1`, [pid])).rejects.toThrow(/cannot be changed or deleted/);
  expect(await value(`select summary from visit_notes where "patientId" = $1`, [pid])).toBe(SUMMARY);
});

test("the author adds a dated correction; the note stays as it was", async () => {
  await doc.click("Add a correction");
  await doc.page.fill(`textarea[id^="correction-"]`, "typo");
  await doc.click("Add correction");
  await doc.see("at least 10 characters");
  await doc.page.fill(`textarea[id^="correction-"]`, CORRECTION);
  await doc.click("Add correction");
  await doc.see("Correction added");

  await waitMail(PAT.email, "has a correction");
  expect(await mailText(PAT.email, "has a correction")).not.toContain("5 mg");

  await pat.go("/dashboard/records");
  await pat.see(CORRECTION);
  await pat.see(`by ${DOC.name}`);
  await pat.see("Medicine: 50 mg once a day.");
  await expect(exec(`delete from visit_note_corrections where text = $1`, [CORRECTION])).rejects.toThrow(/cannot be changed or deleted/);
});

test("a nurse writes a note without a visit, for one of her departments", async () => {
  await nurse.go(`/dashboard/patients/${pid}`);
  await nurse.see(SUMMARY);
  await nurse.dontSee("Add a correction");
  await nurse.click("Write a note");
  expect(await nurse.page.inputValue("#note-visit")).toBe("");
  await nurse.page.fill("#note-summary", NURSE_SUMMARY);
  await nurse.click("Sign and share");
  await nurse.click("Yes, sign and share", "[role=dialog]");
  await nurse.see("Choose the department this note is for");
  await nurse.click("Not yet", "[role=dialog]");
  await nurse.page.selectOption("#note-department", "cardiology");
  await nurse.click("Sign and share");
  await nurse.click("Yes, sign and share", "[role=dialog]");
  await nurse.see("Note signed and shared with the patient");
  await expect(nurse.page.getByRole("button", { name: "Add a correction" }), "only under her own note").toHaveCount(1);

  await waitMail(PAT.email, "A new visit note", 2);
  await pat.go("/dashboard/records");
  await pat.see(NURSE_SUMMARY);
  await pat.see("Note without a visit");
  await pat.see(`${NURSE.name} · Nurse · Cardiology`);
});

test("a draft can be deleted by its author", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Write a note");
  await doc.page.selectOption("#note-visit", "");
  await doc.page.fill("#note-summary", `Draft to delete ${run}`);
  await doc.click("Save draft");
  await doc.see("Draft saved");
  doc.page.once("dialog", (d) => void d.accept());
  await doc.click("Delete draft");
  await doc.see("Draft deleted");
  await gone(doc, `Draft to delete ${run}`);
  expect(await count(`select count(*) from visit_notes where "patientId" = $1`, [pid])).toBe(2);
});

test("others cannot read the notes", async () => {
  await outsider.go(`/dashboard/patients/${pid}`);
  await outsider.see("You do not have access to this record");
  await outsider.dontSee(SUMMARY);
  await rec.go(`/dashboard/patients/${pid}`);
  await rec.seeNotFound();
  await pat.go(`/dashboard/patients/${pid}`);
  await pat.seeNotFound();
  await doc.go("/dashboard/records");
  await doc.seeNotFound();
});

test("the patient's data download has the signed notes and corrections", async () => {
  await pat.go("/dashboard/privacy");
  const res = await pat.fetch("/api/account/export");
  expect(res.status).toBe(200);
  const data = JSON.parse(Buffer.from(res.bytes).toString("utf8")) as { visitNotes: { summary: string; corrections: { text: string }[] }[] };
  expect(data.visitNotes.map((n) => n.summary).sort()).toEqual([NURSE_SUMMARY, SUMMARY].sort());
  expect(data.visitNotes.find((n) => n.summary === SUMMARY)?.corrections.map((c) => c.text)).toEqual([CORRECTION]);
});

test("audit trail: every step, never the text of a note", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" = $1 and action like 'note.%'`, [pid]);
  for (const a of ["note.draft_saved", "note.signed", "note.corrected", "note.draft_deleted"]) expect(actions).toContain(a);
  expect(await count(`select count(*) from audit_events where details::text ilike $1 or details::text ilike '%angina%'`, [`%${run}%`])).toBe(0);
  expect(await mailCount(PAT.email, "A new visit note")).toBe(2);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
