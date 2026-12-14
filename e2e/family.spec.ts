/**
 * Family access: a patient invites their partner ("see only"), reception gives a parent access
 * to a child's record ("see and act", ends at 16), accepting only with the invited address,
 * booking, cancelling and writing for the child, ending access, audit trail.
 */
import { expect, test } from "@playwright/test";
import { Devices, onBase, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, userId, value } from "./support/db";
import { mailCount, mailLink, mailText, waitMail } from "./support/mail";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("fay", "Fay Desk", "reception", "", run);
const DOC = staffPerson("omar", "Dr Omar Heart", "doctor", "cardiology", run);
const ADULT = patientPerson("ada", "Ada Family", run);
const PARTNER = patientPerson("ben", "Ben Partner", run);
const PARENT = patientPerson("paula", "Paula Parent", run);
const OTHER = patientPerson("olga", "Olga Other", run);
const ADULT_RECORD = { given: "Ada", family: `Family${run}`, birth: "1980-02-14" };
const CHILD_RECORD = { given: "Kim", family: `Family${run}`, birth: "2018-04-10" };
const CHILD = `${CHILD_RECORD.given} ${CHILD_RECORD.family}`;
const INVITE = "invited to family access";

let devices: Devices;
let rec: Device, doc: Device, adult: Device, partner: Device, parent: Device, other: Device;
let adultRecord = "", childRecord = "", slug = "";
let partnerAccess = "", parentAccess = "";

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

/** Reception links an account to a record with a code. */
async function link(d: Device, recordId: string, birth: string) {
  await rec.go(`/dashboard/reception/${recordId}`);
  await rec.page.selectOption("#mc-doc", "passport");
  await rec.page.check("label input[type=checkbox]");
  await rec.click("Make code");
  const code = (await rec.page.locator("[data-testid=link-code]").textContent())!.trim();
  await rec.click("Done");
  await d.go("/dashboard/link-record");
  await d.page.fill("#lr-code", code);
  await d.page.fill("#lr-birth", birth);
  await d.page.click("button[type=submit]");
  await d.see("Your account is now linked");
}

test("setup: reception, a doctor taking bookings, four patient accounts, two records", async () => {
  rec = await devices.staff(REC);
  doc = await devices.staff(DOC);
  adult = await devices.patient(ADULT);
  partner = await devices.patient(PARTNER);
  parent = await devices.patient(PARENT);
  other = await devices.patient(OTHER);

  const docId = await userId(DOC.email);
  slug = `omar-heart${run}`;
  await exec(`insert into doctor_profiles ("userId", slug, "displayName", published, "updatedAt") values ($1, $2, $3, true, now())`, [docId, slug, DOC.name]);
  for (let weekday = 1; weekday <= 7; weekday++) {
    await exec(`insert into weekly_hours (id, "doctorId", weekday, "startMinute", "endMinute") values (gen_random_uuid(), $1, $2, 480, 1080)`, [docId, weekday]);
  }

  adultRecord = await registerRecord(rec, ADULT_RECORD);
  await link(adult, adultRecord, ADULT_RECORD.birth);
  childRecord = await registerRecord(rec, CHILD_RECORD);
  await rec.page.selectOption("#dc-department", "cardiology");
  await rec.click("Add");
  await rec.see("since");
});

test("a patient invites their partner to see their record", async () => {
  await adult.go("/dashboard/family");
  await adult.see("Nobody has family access");
  await adult.page.fill("#fi-email", ADULT.email);
  await adult.page.selectOption("#fi-relation", "partner");
  await adult.page.check("input[name=fi-level][type=radio] >> nth=0");
  await adult.click("Send invite");
  await adult.see("That is your own email address");

  await adult.page.fill("#fi-email", PARTNER.email.toUpperCase());
  await adult.click("Send invite");
  await adult.see("Invite sent");
  await adult.see("Invite sent");
  await adult.see(`${PARTNER.email.slice(0, 2)}***@`);
  await adult.page.fill("#fi-email", PARTNER.email);
  await adult.page.selectOption("#fi-relation", "partner");
  await adult.page.check("input[name=fi-level][type=radio] >> nth=0");
  await adult.click("Send invite");
  await adult.see("already has access, or an invite is waiting");

  await waitMail(PARTNER.email, INVITE);
  const mail = await mailText(PARTNER.email, INVITE);
  expect(mail).toContain(ADULT.name);
  expect(mail).toContain("7 days");
});

test("only the invited address can accept", async () => {
  const link = onBase(await mailLink(PARTNER.email, INVITE));
  await other.go(link);
  await other.see("sent to another email address");
  await other.dontSee("Accept family access");

  await partner.go(link);
  await partner.see(`Family access to ${ADULT_RECORD.given} ${ADULT_RECORD.family}'s record`);
  await partner.click("Accept family access");
  await partner.waitPath(/^\/dashboard\/family\/[0-9a-f-]{36}$/);
  partnerAccess = partner.path().split("/").pop()!;
  await partner.see("See only");
  await partner.see("No visit notes yet");
  await partner.dontSee("Write for");
  await partner.dontSee("Book a visit for");

  await waitMail(ADULT.email, "accepted your family access invite");
  await partner.go(link);
  await partner.see("This invite is no longer valid");

  await adult.go("/dashboard/family");
  await adult.see(PARTNER.name);
  await adult.see("Has access");
  await adult.see("Last opened");
});

test("see only: no booking for them, and messages are read-only", async () => {
  await partner.go(`/doctors/${slug}`);
  await partner.see("Book a visit");
  await expect(partner.page.locator("#bk-for"), "no 'Who is the visit for?' for see-only access").toHaveCount(0);

  const conversation = await value(
    `with c as (insert into conversations (id, "patientId", department, subject, "startedById", "startedByRole", "lastAuthorRole")
       values (gen_random_uuid(), $1, 'cardiology', $2, $3, 'patient', 'patient') returning id)
     insert into messages (id, "conversationId", "authorId", "authorRole", body) select gen_random_uuid(), id, $3, 'patient', 'My own question' from c returning "conversationId"`,
    [adultRecord, `Ada asks ${run}`, await userId(ADULT.email)],
  );
  await partner.go(`/dashboard/messages/${conversation}`);
  await partner.see("My own question");
  await partner.see("You can read this conversation");
  await expect(partner.page.locator("#reply-body")).toHaveCount(0);
  await other.go(`/dashboard/messages/${conversation}`);
  await other.seeNotFound();
});

test("reception gives a parent access to a child's record, after the checks", async () => {
  await rec.go(`/dashboard/reception/${childRecord}`);
  await rec.see("Family access");
  await rec.page.locator("summary").filter({ hasText: "Give family access" }).click();
  await rec.see("under 16");
  await rec.page.fill("#rf-email", PARENT.email);
  await rec.page.selectOption("#rf-proof", "birth_certificate");
  await rec.click("Send invite");
  await rec.see("confirm that you checked");
  await rec.page.check("form[aria-label='Give family access'] input[type=checkbox]");
  await rec.click("Send invite");
  await rec.see("Invite sent");
  expect(await value(`select to_char("endsAt", 'YYYY-MM-DD') from family_access where "patientId" = $1`, [childRecord]), "ends on the 16th birthday").toBe("2034-04-10");

  await waitMail(PARENT.email, INVITE);
  expect(await mailText(PARENT.email, INVITE)).toContain("Our reception set up family access");
  await parent.go(onBase(await mailLink(PARENT.email, INVITE)));
  await parent.see("on the 16th birthday");
  await parent.click("Accept family access");
  await parent.waitPath(/^\/dashboard\/family\/[0-9a-f-]{36}$/);
  parentAccess = parent.path().split("/").pop()!;
  await parent.see(CHILD);
  await parent.see("See and act");
});

test("the parent books a visit for the child, then cancels it", async () => {
  await parent.go(`/doctors/${slug}`);
  await parent.page.selectOption("#bk-for", { label: CHILD });
  // Tomorrow or later, so it can still be cancelled online (48 hours rule: pick a day 3+ days ahead).
  const days = parent.page.locator("[aria-labelledby=bk-day-label] button:enabled");
  await days.nth(3).click();
  await parent.page.locator("[aria-labelledby=bk-time-label] button").first().click();
  await parent.click("Book this time");
  await parent.see(`${CHILD} is booked`);

  const visit = await value(`select id from appointments where "patientId" = $1 and "bookedById" = $2 and status = 'booked'`, [childRecord, await userId(PARENT.email)]);
  expect(visit).toBeTruthy();
  expect(await value(`select coalesce("userId", 'none') from appointments where id = $1`, [visit]), "a child without an account").toBe("none");
  await waitMail(PARENT.email, "for a family member");

  await parent.go(`/dashboard/family/${parentAccess}`);
  await parent.see("Booked");
  parent.page.once("dialog", (d) => void d.accept());
  await parent.clickLabel("Cancel visit");
  await parent.see("Visit cancelled");
  await expect.poll(() => value(`select "cancelledBy" from appointments where id = $1`, [visit])).toBe("family");
});

test("the parent writes to the department for the child; the doctor answers", async () => {
  await parent.go(`/dashboard/family/${parentAccess}`);
  await parent.page.selectOption("#nm-department", "cardiology");
  await parent.page.fill("#nm-subject", `Kim's inhaler ${run}`);
  await parent.page.fill("#nm-body", "Kim coughs at night. Should we come in?");
  await parent.click("Send message");
  await parent.waitPath(/^\/dashboard\/messages\/[0-9a-f-]{36}$/);
  await parent.see("Back to family member");

  await doc.go("/dashboard/messages");
  await doc.click(`Kim's inhaler ${run}`);
  await doc.see(`${PARENT.name} · Family member`);
  await doc.page.fill("#reply-body", "Please come in this week.");
  await doc.click("Send");
  await doc.see("Message sent");
  await waitMail(PARENT.email, "new message");
});

test("a child's access ends by itself on the 16th birthday", async () => {
  await exec(`update family_access set "endsAt" = now() - interval '1 minute' where id = $1`, [parentAccess]);
  await parent.go(`/dashboard/family/${parentAccess}`);
  await parent.seeNotFound();
  await parent.go("/dashboard/family");
  await parent.dontSee(CHILD);
});

test("the patient ends the partner's access", async () => {
  await adult.go("/dashboard/family");
  adult.page.once("dialog", (d) => void d.accept());
  await adult.clickLabel(`End access for ${PARTNER.name}`);
  await adult.see("Access ended");
  await waitMail(PARTNER.email, "has ended");
  await partner.go(`/dashboard/family/${partnerAccess}`);
  await partner.seeNotFound();
  expect(await mailCount(PARTNER.email, "has ended")).toBe(1);
});

test("audit trail: every step, without email addresses", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" in ($1, $2) and action like 'family.%'`, [adultRecord, childRecord]);
  for (const a of ["family.invited", "family.accepted", "family.record_viewed", "family.ended"]) expect(actions).toContain(a);
  expect(await count(`select count(*) from audit_events where details::text ilike $1`, [`%${run}@%`])).toBe(0);
  expect(await count(`select count(*) from audit_events where action = 'appointment.booked' and "actorRole" = 'family' and details->>'accessId' = $1`, [parentAccess])).toBe(1);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
