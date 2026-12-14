/**
 * Step 4: doctor hours, days off, public profile and photo, booking, no double booking,
 * move, cancel, reception check-in, reminders, linking the record, deletion, data download.
 */
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { Devices, npmScript, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, rows, value } from "./support/db";
import { mailCount, mailText, waitMail } from "./support/mail";

test.describe.configure({ mode: "serial" });

const run = runId();
const ADMIN = staffPerson("alma", "Alma Admin", "admin", "", run);
const DOC = staffPerson("hanna", `Hanna Kardio${run}`, "doctor", "cardiology,neurology", run);
const REC = staffPerson("rudi", "Rudi Desk", "reception", "", run);
const PA = patientPerson("ada", `Ada Booking${run}`, run);
const PB = patientPerson("ben", `Ben Booking${run}`, run);
const REASON = "Chest pain when climbing stairs";

// Hospital days (Europe/Berlin) as YYYY-MM-DD, and their long labels as the booking panel writes them.
const berlinDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date(Date.now() + offset * 86_400_000));
const longLabel = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${day}T12:00:00Z`));
const [D3, D4, D5, D6] = [3, 4, 5, 6].map(berlinDay);

let devices: Devices;
let admin: Device, doc: Device, rec: Device, A: Device, B: Device, anon: Device;
let docId = "", aId = "", bId = "", slug = "";
let firstVisit = { id: "", ref: "" };
let movedRef = "";
let raceTime = "";
let winner = PA;
let winnerId = "";

const photoUrl = () => `/api/doctors/${slug}/photo`;

/** In the booking panel: the state of a day's button, paging forward to it if needed. */
async function dayState(d: Device, day: string) {
  const label = longLabel(day);
  for (let i = 0; i < 10; i++) {
    const button = d.page.locator(`[aria-labelledby=bk-day-label] button[aria-label^="${label}"]`);
    if (await button.count()) return (await button.first().isDisabled()) ? "disabled" : "free";
    const later = d.page.locator("button[aria-label='Later days']");
    if (!(await later.count()) || (await later.isDisabled())) return "missing";
    await later.click();
    await d.page.waitForTimeout(200);
  }
  return "missing";
}

/** Chooses `day` and shows its free times. */
async function openDay(d: Device, day: string) {
  expect(await dayState(d, day), `${longLabel(day)} has free times`).toBe("free");
  await d.page.locator(`[aria-labelledby=bk-day-label] button[aria-label^="${longLabel(day)}"]`).click();
  await expect(d.page.locator("#bk-time-label")).toContainText(longLabel(day));
}

const freeTimes = (d: Device) => d.page.locator("[aria-labelledby=bk-time-label] button").allInnerTexts();

/** Chooses `day` and its n-th free time. Returns the time, for example "09:30". */
async function pick(d: Device, day: string, nth = 0) {
  await openDay(d, day);
  const button = d.page.locator("[aria-labelledby=bk-time-label] button").nth(nth);
  const time = (await button.innerText()).trim();
  await button.click();
  return time;
}

const berlinTime = (ref: string) => value(`select to_char("startsAt" at time zone 'Europe/Berlin', 'HH24:MI') from appointments where ref = $1`, [ref]);

/** `starts` is an interval from now. With `today`, the start is kept inside today's hospital day (near midnight too). */
async function addVisit(v: { ref: string; userId: string; patientId?: string; department?: string; starts: string; minutes?: number; createdAgo?: string; today?: boolean }) {
  const minutes = v.minutes ?? 30;
  const startsAt = v.today
    ? await value(
        `select greatest(
           least(now() + $1::interval, (date_trunc('day', now() at time zone 'Europe/Berlin') + interval '1 day') at time zone 'Europe/Berlin' - make_interval(mins => $2 + 1)),
           date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin'
         )::text`,
        [v.starts, minutes],
      )
    : null;
  await exec(
    `insert into appointments (id, ref, "doctorId", "userId", "patientId", department, "startsAt", "endsAt", "bookedById", "createdAt")
     values (gen_random_uuid(), $1, $2, $3, $4, $5, coalesce($9::timestamptz, now() + $6::interval), coalesce($9::timestamptz, now() + $6::interval) + make_interval(mins => $7), $3, now() - $8::interval)`,
    [v.ref, docId, v.userId, v.patientId ?? null, v.department ?? "cardiology", v.starts, minutes, v.createdAgo ?? "0 seconds", startsAt],
  );
}

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: admin, doctor (cardiology + neurology), reception and two patients", async () => {
  admin = await devices.staff(ADMIN);
  doc = await devices.staff(DOC);
  rec = await devices.staff(REC);
  A = await devices.patient(PA);
  B = await devices.patient(PB);
  anon = await devices.open("anon");
  await anon.go("/");
  [docId, aId, bId] = await Promise.all([DOC, PA, PB].map((p) => value(`select id from users where email = $1`, [p.email])));
  expect(docId && aId && bId).toBeTruthy();
});

test("menus show the booking screens", async () => {
  await doc.go("/dashboard");
  await doc.see("My schedule");
  await doc.see("My public profile");
  await rec.go("/dashboard");
  await rec.see("Visits today");
  await admin.go("/dashboard");
  await admin.see("Doctors");
  await A.go("/dashboard");
  await A.see("My appointments");
  await A.see("Find a doctor");
  await A.dontSee("opens soon");
});

test("doctor sets weekly hours", async () => {
  await doc.go("/dashboard/schedule");
  await doc.see("Patients can't book you yet");
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) await doc.click(`Add hours on ${day}`);

  await doc.page.locator("input[aria-label='Monday until']").fill("08:00");
  await doc.click("Save hours");
  await doc.see("Monday: please enter a start and an end time, the end after the start");

  await doc.page.locator("input[aria-label='Monday until']").fill("13:00");
  await doc.click("Add hours on Monday");
  await doc.page.locator("input[aria-label='Monday from']").nth(1).fill("12:00");
  await doc.click("Save hours");
  await doc.see("Monday: two blocks of hours overlap");

  await doc.clickLabel("Remove Monday 12:00");
  await doc.click("Save hours");
  await doc.see("Hours saved");
  expect(await value(`select count(*)||'|'||min("startMinute")||'|'||max("endMinute") from weekly_hours where "doctorId" = $1`, [docId]), "7 blocks of 09:00–13:00").toBe("7|540|780");
  expect(await value(`select "visitMinutes" from doctor_profiles where "userId" = $1`, [docId])).toBe("30");
});

test("doctor adds a day off", async () => {
  await doc.page.fill("#off-first", D5);
  await doc.page.fill("#off-last", D5);
  await doc.page.fill("#off-note", "Training");
  await doc.click("Add", "form");
  await doc.see("Days off added");
  await doc.see(longLabel(D5));
  expect(await count(`select count(*) from days_off where "doctorId" = $1`, [docId])).toBe(1);
});

test("doctor fills in and publishes the public profile", async () => {
  await doc.go("/dashboard/doctor-profile");
  await doc.page.click("#pr-published");
  await doc.see("Before publishing, the profile needs a job title and at least one language");

  await doc.page.fill("#pr-title", "Consultant cardiologist");
  await doc.page.fill("#pr-bio", "I look after hearts, with time for your questions.");
  await doc.page.check("input[value=German]");
  await doc.page.check("input[value=English]");
  await doc.page.fill("#pr-education", "MD, Charité Berlin\nSpecialist in cardiology");
  await doc.click("Save profile");
  await doc.see("Profile saved");
  slug = await value(`select slug from doctor_profiles where "userId" = $1`, [docId]);
  expect(slug, "web address made from the name, without Dr").toBe(`hanna-kardio${run}`);
});

test("photo: made again on the server, private until published", async () => {
  // A photo with camera details in it, as phones write them.
  const photo = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 30, g: 120, b: 160 } } })
    .jpeg()
    .withExif({ IFD0: { Make: "TestCam", Model: "Spy 3000", Copyright: "Secret" } })
    .toBuffer();
  expect((await sharp(photo).metadata()).exif, "test photo has camera data").toBeTruthy();
  await doc.page.setInputFiles("#pr-photo", { name: "photo.jpg", mimeType: "image/jpeg", buffer: photo });
  await doc.see("Photo saved");
  expect((await anon.fetch(photoUrl())).status, "before publishing: hidden from the public").toBe(404);
  expect((await doc.fetch(photoUrl())).status, "the doctor sees it").toBe(200);

  await doc.page.click("#pr-published");
  await doc.see("Profile shown on the website");
  const res = await anon.fetch(photoUrl());
  const meta = await sharp(Buffer.from(res.bytes)).metadata();
  expect(res.status).toBe(200);
  expect(res.type).toBe("image/webp");
  expect([meta.width, meta.height]).toEqual([800, 1000]);
  expect(meta.exif, "no camera or GPS data").toBeUndefined();
  expect(res.cache).toContain("public");

  for (const action of ["doctor.hours_updated", "doctor.days_off_added", "doctor.profile_updated", "doctor.photo_updated", "doctor.profile_published"]) {
    expect(await count(`select count(*) from audit_events where action = $1 and "targetId" = $2`, [action, docId]), action).toBeGreaterThanOrEqual(1);
  }
});

test("public pages show the real doctor and no sample content", async () => {
  await anon.go("/doctors");
  await anon.see(`Dr. ${DOC.name}`);
  await anon.see("Consultant cardiologist");
  await anon.dontSee("Layla Haddad");
  expect(await anon.go("/doctors/layla-haddad"), "sample doctor page is gone").toBe(404);

  await anon.go("/");
  await anon.dontSee("Layla Haddad");
  await anon.dontSee("Dr. Haddad");
  await anon.go("/departments/cardiology");
  await anon.see("Book online");
  await anon.dontSee("Layla Haddad");

  await anon.go(`/doctors/${slug}`);
  await anon.see(`Dr. ${DOC.name}`);
  await anon.see("English, German");
  await anon.see("Charité Berlin");
  await anon.see("Sign in to book");
  await expect(anon.page.locator("[aria-labelledby=bk-time-label] button").first()).toBeVisible();
  expect(await dayState(anon, D5), "the day off has no free times").toBe("disabled");

  await doc.go(`/doctors/${slug}`);
  await doc.see("Staff accounts can't book visits");
});

test("patient books a visit", async () => {
  await A.go(`/doctors/${slug}`);
  await expect(A.page.locator("#bk-department"), "two departments: the patient chooses").toBeVisible();
  const time = await pick(A, D3, 0);
  await A.page.fill("#bk-reason", REASON);
  await A.click("Book this time");
  await A.see("You're booked");
  await A.see("Reference");

  const [v] = await rows<{ id: string; ref: string; department: string; reason: string; patientId: string | null }>(
    `select id, ref, department, reason, "patientId" from appointments where "userId" = $1 and status = 'booked'`,
    [aId],
  );
  expect(v).toMatchObject({ department: "cardiology", reason: REASON, patientId: null });
  firstVisit = v;

  const mail = await mailText(PA.email, "is booked");
  expect(mail).toContain(v.ref);
  for (const secret of [DOC.name, "Cardiology", "Chest"]) expect(mail, "the email has no doctor, department or reason").not.toContain(secret);
  expect(await value(`select details::text from audit_events where action = 'appointment.booked' and "targetId" = $1`, [v.id])).toContain("cardiology");
  expect(await count(`select count(*) from audit_events where "targetId" = $1 and details::text ilike '%chest%'`, [v.id]), "no reason in the audit trail").toBe(0);

  await anon.go(`/doctors/${slug}`);
  await openDay(anon, D3);
  const times = await freeTimes(anon);
  expect(times, "the booked time is no longer offered").not.toContain(time);
  expect(times).toHaveLength(7);
});

test("two patients book the same time at once: exactly one gets it", async () => {
  await A.go(`/doctors/${slug}`);
  await B.go(`/doctors/${slug}`);
  const ta = await pick(A, D4, 1);
  const tb = await pick(B, D4, 1);
  expect(ta).toBe(tb);
  raceTime = ta;
  await Promise.all([A.click("Book this time"), B.click("Book this time")]);
  const outcome = async (d: Device) => {
    await expect(d.page.locator("#book")).toContainText(/You're booked|Someone booked|no longer free/);
    return d.page.locator("#book").innerText();
  };
  const [a, b] = await Promise.all([outcome(A), outcome(B)]);
  expect(a.includes("You're booked") !== b.includes("You're booked"), `A: ${a}\nB: ${b}`).toBe(true);
  expect(a + b).toMatch(/Someone booked that time a moment ago|That time is no longer free/);
  expect(await count(`select count(*) from appointments where "doctorId" = $1 and status <> 'cancelled' and "startsAt"::date = $2::date`, [docId, D4])).toBe(1);
  const aWon = a.includes("You're booked");
  winner = aWon ? PA : PB;
  winnerId = aWon ? aId : bId;
});

test("a fifth upcoming visit is refused", async () => {
  for (let n = 0; n < 3; n++) await addVisit({ ref: `MAX${n}${run}`, userId: aId, starts: `${20 + n} days` });
  expect(await count(`select count(*) from appointments where "userId" = $1 and status = 'booked' and "startsAt" > now()`, [aId])).toBeGreaterThanOrEqual(4);
  await A.go(`/doctors/${slug}`);
  await pick(A, D6, 0);
  await A.click("Book this time");
  await A.see("You can have up to 4 upcoming visits");
  await exec(`delete from appointments where ref like $1`, [`MAX%${run}`]);
});

test("patient moves the visit; the reason stays", async () => {
  await A.go("/dashboard/appointments");
  for (const part of [`Dr. ${DOC.name}`, "Cardiology", REASON, firstVisit.ref, "Change time"]) await A.see(part);
  await A.click("Change time");
  await A.waitPath(`/doctors/${slug}`);
  await A.page.waitForLoadState("networkidle");
  await A.see("Choose a new time");
  await A.see("Now:");
  const newTime = await pick(A, D3, 2);
  await A.click("Move my visit");
  await A.see("Your visit is moved");

  const [moved] = await rows<{ ref: string; reason: string }>(`select ref, reason from appointments where "userId" = $1 and status = 'booked' and "movedFromId" = $2`, [aId, firstVisit.id]);
  expect(moved.reason).toBe(REASON);
  movedRef = moved.ref;
  expect(await value(`select status||'|'||"cancelledBy" from appointments where id = $1`, [firstVisit.id])).toBe("cancelled|patient");
  await waitMail(PA.email, "has a new time");

  await doc.go("/dashboard/schedule");
  await doc.see(PA.name);
  await doc.see(newTime);
  await doc.see(REASON);
});

test("reception sees the day's list but can't check in on another day", async () => {
  await rec.go(`/dashboard/visits?day=${D3}`);
  await rec.see(PA.name);
  await rec.see(`Dr. ${DOC.name}`);
  await rec.see("No hospital record linked yet");
  await rec.dontSee("Check in");
});

test("doctor cancels a visit with a reason; the patient is told", async () => {
  await doc.go("/dashboard/schedule");
  await doc.clickLabel(`Cancel visit ${raceTime} ${winner.name}`);
  await doc.click("Cancel visit", "[role=dialog]");
  await doc.see("Please give a short reason");
  await doc.page.fill("#cancel-reason", "I am at a conference that day.");
  await doc.click("Cancel visit", "[role=dialog]");
  await doc.see("Visit cancelled");
  expect(await value(`select status||'|'||"cancelledBy"||'|'||"cancelReason" from appointments where "userId" = $1 and "startsAt"::date = $2::date`, [winnerId, D4])).toBe(
    "cancelled|doctor|I am at a conference that day.",
  );
  expect(await mailText(winner.email, "is cancelled")).toContain("Reason: I am at a conference that day.");
});

test("reception checks a patient in and marks a no-show", async () => {
  // Both visits must be today in hospital time, also when the test runs just before or after midnight there.
  await addVisit({ ref: `TDY1${run}`, userId: aId, starts: "10 minutes", today: true });
  await addVisit({ ref: `TDY2${run}`, userId: bId, department: "neurology", starts: "-40 minutes", today: true });
  await rec.go("/dashboard/visits");
  await rec.see(PA.name);
  await rec.see(PB.name);
  await rec.clickLabel(`Check in ${await berlinTime(`TDY1${run}`)} ${PA.name}`);
  await expect.poll(() => value(`select status from appointments where ref = $1`, [`TDY1${run}`])).toBe("checked_in");
  await rec.clickLabel(`Did not come ${await berlinTime(`TDY2${run}`)} ${PB.name}`);
  await rec.see("Marked as did not come");
  await expect.poll(() => value(`select status from appointments where ref = $1`, [`TDY2${run}`])).toBe("no_show");
});

let recordId = "";

test("linking the hospital record moves the patient's visits to it", async () => {
  recordId = await registerRecord(rec, { given: "Ada", family: `Booking${run}`, birth: "1990-05-20" });
  await rec.page.selectOption("#mc-doc", "passport");
  await rec.page.check("label input[type=checkbox]");
  await rec.click("Make code");
  const code = (await rec.page.locator("[data-testid=link-code]").textContent())!.trim();
  await rec.click("Done");

  await A.go("/dashboard/link-record");
  await A.page.fill("#lr-code", code);
  await A.page.fill("#lr-birth", "1990-05-20");
  await A.page.click("button[type=submit]");
  await A.see("Your account is now linked");
  expect(await count(`select count(*) from appointments where "userId" = $1 and "patientId" is distinct from $2`, [aId, recordId])).toBe(0);

  const mrn = await value(`select mrn from patients where id = $1`, [recordId]);
  await rec.go(`/dashboard/visits?day=${D3}`);
  await rec.see(mrn);
  await rec.see("Record");
});

test("patient cancels online, but not in the last 48 hours", async () => {
  // Ada may already have a "cancelled" email, when she won the race above.
  const before = await mailCount(PA.email, "is cancelled");
  await A.go("/dashboard/appointments");
  await A.clickLabel("Cancel visit on");
  await A.click("Cancel visit", "[role=dialog]");
  await A.see("Visit cancelled");
  await waitMail(PA.email, "is cancelled", before + 1);
  expect(await mailText(PA.email, "is cancelled")).toContain("as you asked");

  await addVisit({ ref: `SOON${run}`, userId: aId, patientId: recordId, starts: "20 hours", createdAgo: "3 days" });
  await A.go("/dashboard/appointments");
  await A.see("Less than 48 hours to go");
});

test("reminder: sent once, about 24 hours before", async () => {
  npmScript("data:housekeeping");
  await waitMail(PA.email, "Reminder");
  expect(await value(`select ("reminderSentAt" is not null)::text from appointments where ref = $1`, [`SOON${run}`])).toBe("true");
  npmScript("data:housekeeping");
  await new Promise((r) => setTimeout(r, 1500));
  expect(await mailCount(PA.email, "Reminder"), "no second reminder").toBe(1);
  const reminder = await mailText(PA.email, "Reminder");
  expect(reminder).toContain(`SOON${run}`);
  expect(reminder).not.toContain(DOC.name);
});

test("admin hides and shows the profile", async () => {
  await admin.go("/dashboard/doctors");
  await admin.see(`Dr. ${DOC.name}`);
  await admin.see("On the website");
  await admin.see("Has hours");
  await admin.click(`Dr. ${DOC.name}`);
  await admin.page.locator("#pr-published").waitFor();
  await admin.page.waitForLoadState("networkidle");
  await admin.page.click("#pr-published");
  await admin.see("Profile hidden");
  await admin.see("Booked visits stay booked");
  expect(await anon.go(`/doctors/${slug}`), "hidden profile is gone").toBe(404);
  expect((await anon.fetch(photoUrl())).status, "so is its photo").toBe(404);

  await admin.page.click("#pr-published");
  await admin.see("Profile shown on the website");
  expect(await anon.go(`/doctors/${slug}`)).toBe(200);
  expect(
    await count(
      `select count(*) from audit_events a join users u on u.id = a."actorId"
       where u.email = $1 and a."actorRole" = 'admin' and a.action in ('doctor.profile_hidden', 'doctor.profile_published')`,
      [ADMIN.email],
    ),
  ).toBe(2);
});

test("download my data includes visits", async () => {
  const data = await A.page.evaluate(async () => (await fetch("/api/account/export")).json());
  const visits = data.visits as { ref: string; reason: string; doctor: unknown }[];
  expect(visits.some((v) => v.ref === movedRef && v.reason === REASON)).toBe(true);
  expect(visits.every((v) => typeof v.doctor === "string")).toBe(true);
});

test("deleting an account removes its visits without a hospital record", async () => {
  await addVisit({ ref: `DEL${run}`, userId: bId, starts: "10 days" });
  await exec(`update users set "deletionRequestedAt" = now(), "deleteAfter" = now() - interval '1 minute' where id = $1`, [bId]);
  npmScript("data:housekeeping");
  expect(await count(`select count(*) from users where id = $1`, [bId])).toBe(0);
  expect(await count(`select count(*) from appointments where ref in ($1, $2)`, [`DEL${run}`, `TDY2${run}`])).toBe(0);
});

test("privacy notice explains visits", async () => {
  await anon.go("/privacy");
  await anon.see("Visits you book");
  await anon.see("never the doctor or department");
  await anon.see("upcoming visits are cancelled");
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
