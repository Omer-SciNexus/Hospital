/**
 * Secure messages: only patients with a linked record, only to departments that care for them
 * or saw them, every doctor and nurse of the department reads and answers, others cannot.
 * Emails without the text, "done" and opening again, staff start from the record, messages never
 * change, data download, audit trail, and messages stay with the record after account deletion.
 */
import { expect, test } from "@playwright/test";
import { Devices, npmScript, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, userId, value } from "./support/db";
import { mailCount, mailText, waitMail } from "./support/mail";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("remy", "Remy Desk", "reception", "", run);
const DOC = staffPerson("ivo", "Dr Ivo Beat", "doctor", "cardiology", run);
const NURSE = staffPerson("lena", "Lena Care", "nurse", "cardiology", run);
const NEURO = staffPerson("vera", "Dr Vera Nerve", "doctor", "neurology", run);
const PAT = patientPerson("max", "Max Message", run);
const LONER = patientPerson("lou", "Lou Unlinked", run);
const RECORD = { given: "Max", family: `Message${run}`, birth: "1979-11-23" };
const NAME = `${RECORD.given} ${RECORD.family}`;

const SUBJECT = `Tablets question ${run}`;
const QUESTION = "Can I take my tablets with food?";
const ANSWER = "Yes, with food is fine. Take them in the morning.";
const DOC_SUBJECT = `Follow-up ${run}`;
const DOC_TEXT = "Please book a follow-up visit in 3 weeks.";

let devices: Devices;
let rec: Device, doc: Device, nurse: Device, neuro: Device, pat: Device, loner: Device;
let pid = "";
let conversation = "";

const CONVERSATION_PATH = /^\/dashboard\/messages\/[0-9a-f-]{36}$/;
/** The conversation's line in the list, which says "(new)" to screen readers when unread. */
const line = (d: Device, subject: string) => d.page.locator("a").filter({ hasText: subject });
const gone = (d: Device, text: string) => expect.poll(() => d.text(), { message: `${d.key} no longer sees "${text}"`, timeout: 30_000 }).not.toContain(text);

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: reception, Cardiology doctor and nurse, a neurologist, two patients", async () => {
  rec = await devices.staff(REC);
  doc = await devices.staff(DOC);
  nurse = await devices.staff(NURSE);
  neuro = await devices.staff(NEURO);
  pat = await devices.patient(PAT);
  loner = await devices.patient(LONER);
});

test("a patient without a linked record is asked to link it first", async () => {
  await loner.go("/dashboard/messages");
  await loner.see("Link your hospital record first");
  await loner.dontSee("New message");
});

test("after linking, the patient can write only to departments that care for them", async () => {
  pid = await registerRecord(rec, RECORD);
  await rec.page.selectOption("#mc-doc", "passport");
  await rec.page.check("label input[type=checkbox]");
  await rec.click("Make code");
  const code = (await rec.page.locator("[data-testid=link-code]").textContent())!.trim();
  await rec.click("Done");
  await pat.go("/dashboard/link-record");
  await pat.page.fill("#lr-code", code);
  await pat.page.fill("#lr-birth", RECORD.birth);
  await pat.page.click("button[type=submit]");
  await pat.see("Your account is now linked");

  await pat.go("/dashboard/messages");
  await pat.see("You can write to a department after a visit");
  await pat.see("not for emergencies");

  await rec.go(`/dashboard/reception/${pid}`);
  await rec.page.selectOption("#dc-department", "cardiology");
  await rec.click("Add");
  // "since" is already on the page (the link), so wait for the saved row instead.
  await expect.poll(() => count(`select count(*) from department_care where "patientId" = $1 and "endedAt" is null`, [pid])).toBe(1);

  await pat.go("/dashboard/messages");
  const options = await pat.page.locator("#nm-department option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value).filter(Boolean));
  expect(options).toEqual(["cardiology"]);
});

test("the patient starts a conversation; another department is refused by the server", async () => {
  await pat.page.selectOption("#nm-department", "cardiology");
  await pat.page.fill("#nm-body", QUESTION);
  await pat.click("Send message");
  await pat.see("give it a short subject");

  // A changed form cannot reach a department that does not care for the patient.
  await pat.page.locator("#nm-department").evaluate((el) => {
    const option = document.createElement("option");
    option.value = "neurology";
    el.appendChild(option);
  });
  await pat.page.selectOption("#nm-department", "neurology");
  await pat.page.fill("#nm-subject", SUBJECT);
  await pat.click("Send message");
  await pat.see("Choose one of the departments in the list");
  expect(await count(`select count(*) from conversations where "patientId" = $1`, [pid])).toBe(0);

  await pat.page.selectOption("#nm-department", "cardiology");
  await pat.click("Send message");
  await pat.waitPath(CONVERSATION_PATH);
  conversation = pat.path().split("/").pop()!;
  await pat.see(QUESTION);
  await pat.see("You ·");
  expect(await pat.page.title(), "no subject in the page title").not.toContain(SUBJECT);
});

test("every doctor and nurse of the department sees it; other departments don't", async () => {
  await doc.go("/dashboard/messages");
  await doc.see("Department inbox");
  await doc.see(SUBJECT);
  await doc.see(NAME);
  await doc.see("Waiting for answer");

  await neuro.go("/dashboard/messages");
  await neuro.dontSee(SUBJECT);
  await neuro.go(`/dashboard/messages/${conversation}`);
  await neuro.seeNotFound();
  await rec.go("/dashboard/messages");
  await rec.seeNotFound();
  await loner.go(`/dashboard/messages/${conversation}`);
  await loner.seeNotFound();
});

test("the nurse answers; the patient gets an email without the text", async () => {
  await nurse.go("/dashboard/messages");
  await nurse.click(SUBJECT);
  await nurse.waitPath(`/dashboard/messages/${conversation}`);
  await nurse.see(QUESTION);
  await nurse.see(`${NAME} · Patient`);
  await nurse.page.fill("#reply-body", ANSWER);
  await nurse.click("Send");
  await nurse.see("Message sent");
  await nurse.see(ANSWER);

  await waitMail(PAT.email, "new message");
  const mail = await mailText(PAT.email, "new message");
  for (const secret of [ANSWER, SUBJECT, "Cardiology", NURSE.name]) expect(mail, `the email does not say "${secret}"`).not.toContain(secret);

  await doc.go("/dashboard/messages");
  await gone(doc, SUBJECT);
  await doc.go("/dashboard/messages?show=open");
  await doc.see(SUBJECT);

  await pat.go("/dashboard/messages");
  await expect(line(pat, SUBJECT)).toContainText("(new)");
  await pat.click(SUBJECT);
  await pat.see(ANSWER);
  await pat.see(`${NURSE.name} · Nurse`);
  await pat.go("/dashboard/messages");
  await expect(line(pat, SUBJECT)).not.toContainText("(new)");
});

test("done, and opened again when the patient writes", async () => {
  await doc.go(`/dashboard/messages/${conversation}`);
  await doc.click("Mark as done");
  await doc.see("Marked as done");
  await doc.see("marked as done");
  await doc.go("/dashboard/messages?show=closed");
  await doc.see(SUBJECT);

  await pat.go(`/dashboard/messages/${conversation}`);
  await pat.see("The care team marked this conversation as done");
  await pat.page.fill("#reply-body", "Thank you! One more question: and in the evening?");
  await pat.click("Send");
  await pat.see("Message sent");
  await gone(pat, "marked this conversation as done");

  await doc.go("/dashboard/messages");
  await doc.see(SUBJECT);
  expect(await count(`select count(*) from conversations where id = $1 and "closedAt" is null and "lastAuthorRole" = 'patient'`, [conversation])).toBe(1);
});

test("a doctor writes to the patient from the record", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.see("Messages");
  await doc.see(SUBJECT);
  await doc.click("Write to the patient");
  expect(await doc.page.inputValue("#nm-department")).toBe("cardiology");
  await doc.page.fill("#nm-subject", DOC_SUBJECT);
  await doc.page.fill("#nm-body", DOC_TEXT);
  await doc.click("Send message");
  await doc.waitPath(CONVERSATION_PATH);
  await doc.see(DOC_TEXT);

  await waitMail(PAT.email, "new message", 2);
  await pat.go("/dashboard/messages");
  await expect(line(pat, DOC_SUBJECT)).toContainText("(new)");
});

test("messages never change: the database refuses it", async () => {
  await expect(exec(`update messages set body = 'changed' where "conversationId" = $1`, [conversation])).rejects.toThrow(/cannot be changed or deleted/);
  await expect(exec(`delete from messages where "conversationId" = $1`, [conversation])).rejects.toThrow(/cannot be changed or deleted/);
});

test("the patient's data download has the conversations", async () => {
  await pat.go("/dashboard/privacy");
  const res = await pat.fetch("/api/account/export");
  expect(res.status).toBe(200);
  const data = JSON.parse(Buffer.from(res.bytes).toString("utf8")) as { messages: { subject: string; messages: { text: string; from: string }[] }[] };
  expect(data.messages.map((c) => c.subject).sort()).toEqual([DOC_SUBJECT, SUBJECT].sort());
  const first = data.messages.find((c) => c.subject === SUBJECT)!;
  expect(first.messages.map((m) => m.text)).toEqual([QUESTION, ANSWER, "Thank you! One more question: and in the evening?"]);
  expect(first.messages[1].from).toBe(`${NURSE.name}, Nurse`);
});

test("audit trail: every step, never the text", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" = $1 and action like 'message.%'`, [pid]);
  for (const a of ["message.conversation_started", "message.sent", "message.conversation_viewed", "message.conversation_closed"]) expect(actions).toContain(a);
  expect(await count(`select count(*) from audit_events where details::text ilike '%tablets%' or details::text ilike '%follow-up%'`)).toBe(0);
});

test("after the patient's account is deleted, the messages stay with the record", async () => {
  const before = await count(`select count(*) from messages m join conversations c on c.id = m."conversationId" where c."patientId" = $1`, [pid]);
  const id = await userId(PAT.email);
  await exec(`update users set "deletionRequestedAt" = now() - interval '8 days', "deleteAfter" = now() - interval '1 minute' where id = $1`, [id]);
  npmScript("data:housekeeping");
  expect(await count(`select count(*) from users where id = $1`, [id]), "the account is gone").toBe(0);
  expect(await count(`select count(*) from messages m join conversations c on c.id = m."conversationId" where c."patientId" = $1`, [pid])).toBe(before);
  expect(await count(`select count(*) from messages m join conversations c on c.id = m."conversationId" where c."patientId" = $1 and m."authorId" = $2`, [pid, id])).toBe(0);

  await doc.go(`/dashboard/messages/${conversation}`);
  await doc.see(QUESTION);
  await doc.see(`${NAME} · Patient`);
  expect(await mailCount(PAT.email, "new message")).toBe(2);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
