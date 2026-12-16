/**
 * Hospital stays: an admin sets up wards and beds, a doctor admits, doctors and nurses give and
 * change beds, nurses keep SBAR notes and hand the ward over to a named nurse who confirms, a
 * doctor writes the discharge letter and discharges. Patients and family members see the wards
 * and dates, never the bed or the handover. Nothing is deleted (also in the database).
 */
import { expect, test } from "@playwright/test";
import { Devices, patientPerson, registerRecord, runId, staffPerson, type Device } from "./support/app";
import { closeDb, count, exec, userId, value } from "./support/db";

test.describe.configure({ mode: "serial" });

const run = runId();
const REC = staffPerson("remy", "Remy Desk", "reception", "", run);
const ADMIN = staffPerson("abel", "Abel Admin", "admin", "", run);
const DOC = staffPerson("dora", "Dr Dora Ward", "doctor", "cardiology", run);
const NURSE = staffPerson("nell", "Nell Night", "nurse", "cardiology", run);
const NURSE2 = staffPerson("noor", "Noor Day", "nurse", "cardiology", run);
const PAT = patientPerson("paul", "Paul Bedford", run);
const FAM = patientPerson("pia", "Pia Bedford", run);
const RECORD = { given: "Paul", family: `Bedford${run}`, birth: "1948-02-11" };
const NAME = `${RECORD.given} ${RECORD.family}`;
const CARDIO = `Ward C${run}`;
const NEURO = `Ward N${run}`;
const REASON = `Chest pain at rest ${run}`;
const SBAR1 = `Admitted with chest pain ${run}`;
const SBAR2 = `Pain free since noon ${run}`;
const SBAR3 = `Walked to the toilet alone ${run}`;
const LETTER = `Two nights on the ward, no heart attack ${run}`;
const MISTAKE = `Wrong patient chosen ${run}`;

let devices: Devices;
let rec: Device, admin: Device, doc: Device, nurse: Device, nurse2: Device, pat: Device, fam: Device;
let pid = "";
let accessId = "";
let cardioId = "";
let neuroId = "";
const bed = (ward: string, label: string) => value(`select id from beds where "wardId" = $1 and label = $2`, [ward, label]);
const openStay = () => value(`select id from hospital_stays where "patientId" = $1 and status = 'admitted'`, [pid]);
const stayPanel = (d: Device) => d.page.locator("section#stay");

test.beforeAll(({ browser }) => {
  devices = new Devices(browser);
});

test.afterAll(async () => {
  await devices?.close();
  await closeDb();
});

test("setup: staff, a linked patient, a family member, emergency access for the doctor", async () => {
  rec = await devices.staff(REC);
  admin = await devices.staff(ADMIN);
  doc = await devices.staff(DOC);
  nurse = await devices.staff(NURSE);
  nurse2 = await devices.staff(NURSE2);
  pat = await devices.patient(PAT);
  fam = await devices.patient(FAM);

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

  // Family access and break the glass are tested in their own files.
  accessId = await value(
    `insert into family_access (id, "patientId", "userId", level, relation, "grantedBy", "inviteEmail", "acceptedAt")
     values (gen_random_uuid(), $1, $2, 'view', 'child', 'patient', $3, now()) returning id`,
    [pid, await userId(FAM.email), FAM.email],
  );
  // The patient arrives in the emergency room: the cardiologist opens the record with emergency access.
  await exec(`insert into emergency_access (id, "patientId", "userId", category, reason, "expiresAt") values (gen_random_uuid(), $1, $2, 'emergency', 'test', now() + interval '4 hours')`, [
    pid,
    await userId(DOC.email),
  ]);
});

test("an admin sets up two wards with beds, and closes one bed for cleaning", async () => {
  await admin.go("/dashboard");
  await admin.see("Wards and beds");
  await admin.go("/dashboard/wards");
  for (const [name, department] of [
    [CARDIO, "cardiology"],
    [NEURO, "neurology"],
  ]) {
    await admin.page.fill("#ward-name", name);
    await admin.page.selectOption("#ward-department", department);
    await admin.click("Add ward");
    await admin.see("Ward added");
    await admin.see(name);
  }
  cardioId = await value(`select id from wards where name = $1`, [CARDIO]);
  neuroId = await value(`select id from wards where name = $1`, [NEURO]);

  await admin.page.fill("#ward-name", CARDIO);
  await admin.page.selectOption("#ward-department", "cardiology");
  await admin.click("Add ward");
  await admin.see("A ward or bed with this name already exists.");

  await admin.page.fill(`#beds-${cardioId}`, "1-3");
  await admin.click("Add beds", `section[aria-label="Ward ${CARDIO}"]`);
  await admin.see("Beds added");
  await expect.poll(() => count(`select count(*) from beds where "wardId" = $1`, [cardioId])).toBe(3);
  await admin.page.fill(`#beds-${neuroId}`, "1");
  await admin.click("Add beds", `section[aria-label="Ward ${NEURO}"]`);
  await expect.poll(() => count(`select count(*) from beds where "wardId" = $1`, [neuroId])).toBe(1);

  await admin.page.fill(`#beds-${cardioId}`, "2");
  await admin.click("Add beds", `section[aria-label="Ward ${CARDIO}"]`);
  await admin.see("A ward or bed with this name already exists.");
  await admin.page.fill(`#beds-${cardioId}`, "5-1");
  await admin.click("Add beds", `section[aria-label="Ward ${CARDIO}"]`);
  await admin.see("counts down");

  const bed3 = await bed(cardioId, "3");
  await admin.page.selectOption(`#bed-${bed3}`, "closed:cleaning");
  await admin.page.locator(`li:has(#bed-${bed3}) button`, { hasText: "Save" }).click();
  await admin.see("Bed saved");
  await expect.poll(() => value(`select status || ':' || "closedReason" from beds where id = $1`, [bed3])).toBe("closed:cleaning");
});

test("a doctor admits the patient, waiting for a bed; the ward's department starts caring", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await expect(stayPanel(doc)).toContainText("Not in hospital now");
  await doc.click("Admit to a ward");
  await doc.click("Admit", "form[aria-label='Admit to a ward']");
  await doc.see("Choose a ward");
  await doc.page.selectOption("#stay-ward", cardioId);
  await doc.click("Admit", "form[aria-label='Admit to a ward']");
  await doc.see("Write why the patient is admitted");
  await doc.page.fill("#stay-reason", REASON);
  await doc.click("Admit", "form[aria-label='Admit to a ward']");
  await doc.see("Patient admitted");
  await expect(stayPanel(doc)).toContainText("In hospital");
  await expect(stayPanel(doc)).toContainText("Waiting for a bed");
  await expect(stayPanel(doc)).toContainText(REASON);
  await expect(stayPanel(doc)).toContainText(`by ${DOC.name}`);

  expect(await count(`select count(*) from department_care where "patientId" = $1 and department = 'cardiology' and "endedAt" is null`, [pid])).toBe(1);
  // Only one open stay per patient.
  await expect(exec(`insert into hospital_stays (id, "patientId", "wardId") values (gen_random_uuid(), $1, $2)`, [pid, neuroId])).rejects.toThrow(/one_open_per_patient/);
});

test("a nurse gives a bed on the ward board; closed beds and full beds are refused", async () => {
  // The nurse sees the patient through the department the admission opened.
  await nurse.go("/dashboard");
  await nurse.see("Open ward board");
  await nurse.go(`/dashboard/ward?ward=${cardioId}`);
  await nurse.see(`Ward board: ${CARDIO}`);
  const waiting = nurse.page.locator(`section[aria-label="Waiting for a bed"] li`, { hasText: NAME });
  await waiting.locator("button", { hasText: "Give a bed" }).click();
  const stayId = await openStay();
  const bed1 = await bed(cardioId, "1");
  // Nurses only get beds of their own department's wards.
  await expect(nurse.page.locator(`#move-${stayId} option[value^="${neuroId}"]`)).toHaveCount(0);
  await expect(nurse.page.locator(`#move-${stayId} option[value="${cardioId}|${await bed(cardioId, "3")}"]`)).toHaveCount(0);
  await nurse.page.selectOption(`#move-${stayId}`, `${cardioId}|${bed1}`);
  await nurse.click("Save", `section[aria-label="Waiting for a bed"]`);
  await nurse.see("Bed changed");
  await expect(nurse.page.locator(`li[aria-label="Bed 1"]`)).toContainText(NAME);
  await expect(nurse.page.locator(`li[aria-label="Bed 3"]`)).toContainText("Closed: Cleaning");

  // Another patient cannot take the same bed, or a closed one; an occupied bed or ward cannot close.
  const other = await value(
    `insert into patients (id, mrn, "givenName", "familyName", "birthDate") values (gen_random_uuid(), $1, 'Test', $2, '1960-01-01') returning id`,
    [`AH${String(Date.now()).slice(-8)}`, `Other${run}`],
  );
  await expect(exec(`insert into hospital_stays (id, "patientId", "wardId", "bedId") values (gen_random_uuid(), $1, $2, $3)`, [other, cardioId, bed1])).rejects.toThrow(/one_patient_per_bed/);
  await expect(exec(`insert into hospital_stays (id, "patientId", "wardId", "bedId") values (gen_random_uuid(), $1, $2, $3)`, [other, cardioId, await bed(cardioId, "3")])).rejects.toThrow(
    /not open/,
  );
  await expect(exec(`insert into hospital_stays (id, "patientId", "wardId", "bedId") values (gen_random_uuid(), $1, $2, $3)`, [other, neuroId, bed1])).rejects.toThrow(/not open in this ward/);
  await expect(exec(`update beds set status = 'closed', "closedReason" = 'repair' where id = $1`, [bed1])).rejects.toThrow(/cannot be closed/);
  await expect(exec(`update wards set "closedAt" = now() where id = $1`, [cardioId])).rejects.toThrow(/cannot be closed/);
  await expect(exec(`update wards set department = 'neurology' where id = $1`, [cardioId])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`delete from beds where id = $1`, [bed1])).rejects.toThrow(/cannot be deleted/);
});

test("nurses keep an SBAR per patient; every save is kept; opening the page is logged once", async () => {
  await nurse.go(`/dashboard/handover?ward=${cardioId}`);
  const item = nurse.page.locator(`ul[aria-label="Patients"] > li`, { hasText: NAME });
  await expect(item).toContainText("Bed 1");
  await expect(item).toContainText("No SBAR yet");
  await item.locator("button", { hasText: "Write SBAR" }).click();
  const stayId = await openStay();
  await nurse.click("Save SBAR");
  await nurse.see("Write at least one part of the SBAR");
  await nurse.page.fill(`#sbar-${stayId}-situation`, SBAR1);
  await nurse.page.fill(`#sbar-${stayId}-recommendation`, SBAR2);
  await nurse.click("Save SBAR");
  await nurse.see("SBAR saved");
  await expect(item).toContainText(SBAR2);
  await expect(item).toContainText(`By ${NURSE.name}`);

  await nurse.go(`/dashboard/handover?ward=${cardioId}`);
  expect(await count(`select count(*) from sbar_notes where "stayId" = $1`, [stayId])).toBe(1);
  expect(await count(`select count(*) from audit_events where action = 'patient.record_viewed' and "targetId" = $1 and "actorId" = $2 and details->>'basis' = 'handover'`, [pid, await userId(NURSE.email)])).toBe(1);
  const sbarId = await value(`select id from sbar_notes where "stayId" = $1`, [stayId]);
  await expect(exec(`update sbar_notes set situation = 'x' where id = $1`, [sbarId])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`delete from sbar_notes where id = $1`, [sbarId])).rejects.toThrow(/cannot be deleted/);
});

test("the nurse hands the ward to a named nurse; a later SBAR does not change the handover; the incoming nurse confirms", async () => {
  await nurse.go(`/dashboard/handover?ward=${cardioId}`);
  await nurse.click("Hand over", "form[aria-label='Hand over this ward']");
  await nurse.see("Choose the nurse who takes over");
  await nurse.page.selectOption("#handover-to", await userId(NURSE2.email));
  await nurse.page.fill("#handover-note", `Quiet night ${run}`);
  await nurse.click("Hand over", "form[aria-label='Hand over this ward']");
  await nurse.see(`Hand ${CARDIO} over to ${NURSE2.name}?`);
  await nurse.click("Yes, hand over");
  await nurse.see("Ward handed over");
  await nurse.see(`Waiting for them to confirm`);

  // The SBAR changes after the handover: the handover keeps the old one.
  const stayId = await openStay();
  const item = nurse.page.locator(`ul[aria-label="Patients"] > li`, { hasText: NAME });
  await item.locator("button", { hasText: "Update SBAR" }).click();
  await nurse.page.fill(`#sbar-${stayId}-recommendation`, SBAR3);
  await nurse.click("Save SBAR");
  await nurse.see("SBAR saved");
  expect(await count(`select count(*) from sbar_notes where "stayId" = $1`, [stayId])).toBe(2);

  await nurse2.go("/dashboard");
  await nurse2.see("A handover is waiting for you to confirm.");
  await nurse2.go("/dashboard/handover");
  const incoming = nurse2.page.locator(`section[aria-label="Handovers waiting for you"]`);
  await expect(incoming).toContainText(`${NURSE.name} handed ${CARDIO} over to you`);
  await expect(incoming).toContainText(SBAR2);
  await expect(incoming).not.toContainText(SBAR3);
  await expect(incoming).toContainText(`Quiet night ${run}`);
  await nurse2.click("I have received this handover");
  await nurse2.see("Handover confirmed");
  await nurse2.go(`/dashboard/handover?ward=${cardioId}`);
  await expect(nurse2.page.locator(`ul[aria-label="Earlier handovers"]`)).toContainText("Confirmed");

  const handover = await value(`select id from handovers where "wardId" = $1 and status = 'accepted'`, [cardioId]);
  expect(await count(`select count(*) from handover_items where "handoverId" = $1`, [handover])).toBe(1);
  await expect(exec(`update handovers set status = 'given', "acceptedAt" = null where id = $1`, [handover])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`delete from handover_items where "handoverId" = $1`, [handover])).rejects.toThrow(/cannot be changed/);

  // A handover nobody confirmed yet can be taken back.
  await nurse.go(`/dashboard/handover?ward=${cardioId}`);
  await nurse.page.selectOption("#handover-to", await userId(NURSE2.email));
  await nurse.click("Hand over", "form[aria-label='Hand over this ward']");
  await nurse.click("Yes, hand over");
  await nurse.see("Ward handed over");
  await nurse.click("Withdraw this handover");
  await nurse.see("Handover withdrawn");
  expect(await value(`select status from handovers where "wardId" = $1 order by "givenAt" desc limit 1`, [cardioId])).toBe("withdrawn");
});

test("reception sees who is where, nothing clinical", async () => {
  await rec.go("/dashboard/ward");
  await rec.see("Who is in which ward");
  const table = rec.page.locator(`table[aria-label="Patients in ${CARDIO}"]`);
  await expect(table).toContainText(`${RECORD.family}, ${RECORD.given}`);
  await expect(table).toContainText(RECORD.birth);
  await rec.dontSee(REASON);
  await rec.dontSee(SBAR1);
});

test("the doctor writes and signs the discharge letter from the stay panel", async () => {
  await nurse.go(`/dashboard/patients/${pid}`);
  await expect(nurse.page.locator(`#note-visit option[value^="stay:"]`)).toHaveCount(0);
  await nurse.click("Write a note");
  await expect(nurse.page.locator(`#note-visit option[value^="stay:"]`)).toHaveCount(0);

  await doc.go(`/dashboard/patients/${pid}`);
  await expect(stayPanel(doc)).toContainText("Not written yet");
  await doc.click("Write the discharge letter");
  await doc.page.locator("form[aria-label='New discharge letter']").waitFor();
  await doc.page.fill("#note-summary", LETTER);
  await doc.click("Sign and share");
  await doc.click("Yes, sign and share");
  await doc.see("Note signed and shared with the patient");
  await doc.go(`/dashboard/patients/${pid}`);
  await expect(stayPanel(doc)).toContainText(`Signed by ${DOC.name}`);
  await doc.see(`Discharge letter: ${CARDIO}`);
});

test("a doctor moves the patient to another department's ward, then discharges home and ends that care", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Change bed or ward");
  await doc.page.selectOption("#stay-ward", neuroId);
  await doc.page.selectOption("#stay-bed", await bed(neuroId, "1"));
  await doc.click("Save", "form[aria-label='Change bed or ward']");
  await doc.see("Bed changed");
  await expect(stayPanel(doc)).toContainText(NEURO);
  expect(await count(`select count(*) from department_care where "patientId" = $1 and department = 'neurology' and "endedAt" is null`, [pid])).toBe(1);
  await stayPanel(doc).locator("summary", { hasText: "Bed and ward changes" }).click();
  await expect(stayPanel(doc)).toContainText(`moved to ${NEURO}, bed 1`);

  await doc.click("Discharge", "section#stay");
  await doc.click("Discharge patient", "section#stay");
  await doc.see("Choose where the patient goes");
  await doc.page.selectOption("#stay-destination", "home");
  await doc.page.check("#stay-end-care");
  await doc.click("Discharge patient", "section#stay");
  await doc.see("Patient discharged");
  await expect(stayPanel(doc)).toContainText("Not in hospital now");
  await expect(stayPanel(doc)).toContainText("Discharged to: Home");
  expect(await count(`select count(*) from department_care where "patientId" = $1 and department = 'neurology' and "endedAt" is null`, [pid])).toBe(0);
  expect(await count(`select count(*) from department_care where "patientId" = $1 and department = 'cardiology' and "endedAt" is null`, [pid])).toBe(1);

  const stay = await value(`select id from hospital_stays where "patientId" = $1 and status = 'discharged'`, [pid]);
  await expect(exec(`update hospital_stays set destination = 'other' where id = $1`, [stay])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`update hospital_stays set status = 'admitted', "dischargedAt" = null, destination = null where id = $1`, [stay])).rejects.toThrow(/cannot be changed/);
  await expect(exec(`delete from hospital_stays where id = $1`, [stay])).rejects.toThrow(/cannot be deleted/);
});

test("an admission by mistake is cancelled with a reason: crossed out for staff, hidden from the patient", async () => {
  await doc.go(`/dashboard/patients/${pid}`);
  await doc.click("Admit to a ward");
  await doc.page.selectOption("#stay-ward", cardioId);
  await doc.page.selectOption("#stay-bed", await bed(cardioId, "2"));
  await doc.page.fill("#stay-reason", "Test admission");
  await doc.click("Admit", "form[aria-label='Admit to a ward']");
  await doc.see("Patient admitted");
  await doc.click("Admitted by mistake");
  await doc.click("Cancel this admission");
  await doc.see("Write why this admission was a mistake");
  await doc.page.fill("#stay-cancel-reason", MISTAKE);
  await doc.click("Cancel this admission");
  await doc.see("Admission cancelled");
  await expect(stayPanel(doc)).toContainText("Cancelled");
  await expect(stayPanel(doc)).toContainText(MISTAKE);
  // The bed is free again.
  expect(await count(`select count(*) from hospital_stays where "bedId" = $1 and status = 'admitted'`, [await bed(cardioId, "2")])).toBe(0);
});

test("patients and family members see the department, wards, dates and the letter; never the bed, reason or SBAR", async () => {
  await pat.go("/dashboard/records");
  const stays = pat.page.locator(`ul[aria-label="Hospital stays"] > li`);
  await expect(stays).toHaveCount(1);
  await expect(stays.first()).toContainText("Cardiology, Neurology");
  await expect(stays.first()).toContainText(`${CARDIO} (from`);
  await expect(stays.first()).toContainText(NEURO);
  await expect(stays.first()).toContainText("Went to: Home");
  await expect(stays.first()).toContainText("The discharge letter is ready");
  await pat.see(LETTER);
  for (const hidden of [REASON, SBAR1, MISTAKE, "Bed 1", "bed 1"]) await pat.dontSee(hidden);

  await pat.go("/dashboard/privacy");
  await pat.see("Nurse handover on your ward");

  await fam.go(`/dashboard/family/${accessId}`);
  await fam.see("Hospital stays");
  await fam.see(CARDIO);
  await fam.see(LETTER);
  for (const hidden of [REASON, SBAR1, MISTAKE]) await fam.dontSee(hidden);
});

test("data download has the stays without the reason or the handover", async () => {
  const res = await pat.fetch("/api/account/export");
  expect(res.status).toBe(200);
  const text = Buffer.from(res.bytes).toString("utf8");
  const data = JSON.parse(text) as { hospitalStays: { wentTo: string; dischargeLetterSigned: boolean; wards: { name: string }[] }[]; visitNotes: { dischargeLetterFor?: string }[] };
  expect(data.hospitalStays).toHaveLength(1);
  expect(data.hospitalStays[0]).toMatchObject({ wentTo: "Home", dischargeLetterSigned: true });
  expect(data.hospitalStays[0].wards.map((w) => w.name)).toEqual([CARDIO, NEURO]);
  expect(data.visitNotes.some((n) => n.dischargeLetterFor?.startsWith(NEURO))).toBe(true);
  for (const hidden of [REASON, SBAR1, MISTAKE]) expect(text).not.toContain(hidden);
});

test("audit trail: every step, ids only", async () => {
  const actions = await value(`select string_agg(distinct action, ',') from audit_events where "targetId" in ($1, $2) and (action like 'stay.%' or action like 'sbar.%' or action like 'handover.%')`, [pid, cardioId]);
  for (const a of ["stay.admitted", "stay.moved", "stay.discharged", "stay.cancelled", "sbar.saved", "handover.given", "handover.accepted", "handover.withdrawn"]) expect(actions).toContain(a);
  expect(await count(`select count(*) from audit_events where action like 'ward.%' and "targetId" = $1`, [cardioId])).toBeGreaterThanOrEqual(3);
  expect(await count(`select count(*) from audit_events where "targetId" in ($1, $2) and details::text ilike $3`, [pid, cardioId, `%${run}%`])).toBe(0);
});

test("no errors in the browsers", () => {
  expect(devices.errors).toEqual([]);
});
