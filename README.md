# Aurelia Hospital

A hospital website with a patient portal, staff dashboards, a health marketplace and a
"Find my department" chatbot. Built with Next.js 15, TypeScript, Tailwind CSS 4,
PostgreSQL and Prisma.

> **Status:** the app is moving from a browser-only demo to a real product, one part at a
> time. Until a part is moved, it runs only in **demo mode** (see below).

## Demo mode and real mode

The `NEXT_PUBLIC_DEMO_MODE` setting chooses how the app runs. It is fixed at build time,
so rebuild after you change it.

| | Demo mode (`true`, default) | Real mode (`false`) |
|---|---|---|
| Sign-in | Any email works, or pick a role | Real patient accounts (see below) |
| Dashboards | All screens, made-up data | Overview, Account & security, My hospital record, Patients, Reception, Staff accounts, Access review; more as each part is ready |
| Data | Saved only in the visitor's browser | Saved in PostgreSQL |
| Database and email | Optional | Required |

## What you need

- Node.js 22 (20.19 or newer works)
- Docker Desktop, for the database and the test mail inbox

## Start for development

```bash
npm install
cp .env.example .env          # then check the values
npm run services:up           # PostgreSQL on port 5433, mail inbox on port 8025
npm run db:migrate            # create the database tables
npm run dev                   # http://localhost:3000
```

Check that everything is connected: open http://localhost:3000/api/health. You should see
`"database": "ok"`.

The test mail inbox is at http://localhost:8025. Every email the app sends lands there.
Nothing reaches real people.

### Try real accounts

In `.env`, set `NEXT_PUBLIC_DEMO_MODE=false`, fill in `BETTER_AUTH_SECRET` (the command is
in `.env.example`) and set `NEXT_PUBLIC_SITE_URL` to the address you open, for example
`http://localhost:3000`. Restart `npm run dev`. Sign up, then open the confirmation email
in the test inbox.

Use `127.0.0.1`, not `localhost`, for `DATABASE_URL` and `SMTP_HOST`. On some machines
`localhost` means the IPv6 address, which Docker does not listen on.

## Accounts (real mode)

Sign-in uses [Better Auth](https://www.better-auth.com) with sessions stored in PostgreSQL.
The setup is in `src/server/auth.ts`.

- **Patients sign up themselves** and must confirm their email before they can sign in.
  They must accept the privacy notice; the version and time are saved on the account.
- **Passwords:** at least 12 characters. Passwords found in known data leaks are refused
  (only the first 5 characters of the password's SHA-1 hash leave the server).
- **No account guessing:** sign-up, sign-in and "forgot password" give the same answer
  whether or not an email has an account. If someone signs up with a known email, the
  owner gets an email instead.
- **Password reset** links work once, for 1 hour. A reset or a change signs the person out
  everywhere else and sends a "your password was changed" email.
- **Limits:** for example 10 sign-in tries per minute from one address. Counters are in the
  database, so they hold across restarts.
- **Roles** (`patient`, `doctor`, `nurse`, `admin`, `pharmacist`, `billing`, `reception`) are
  stored on the account and can never be set from a form. Everyone who signs up is a
  patient. One person can have several roles.
- **Audit trail:** sign-ups, sign-ins, email checks, password changes and every admin
  action are written to `audit_events`, with ids only (plus the IP address for sign-in
  events), never names, emails, passwords, tokens or medical details.
- Sign-in endpoints that we do not use (social login, account deletion, email change,
  turning two-step login off, Better Auth's own session list) are switched off.

### Sign-in protection

- **Wrong passwords:** 5 wrong passwords for one email within 15 minutes pause sign-in with that
  email for 15 minutes, even with the right password. The owner gets an email. Resetting the
  password ends the pause at once. Emails without an account get exactly the same answers, so
  the pause tells nobody who has an account. The counter (`sign_in_failures`) stores a keyed
  hash of the email, never the address.
- **New device:** each browser gets a random device cookie (`aurelia_device`, http-only; only a
  keyed hash is stored in `known_devices`). A finished sign-in from a browser the person has not
  used before sends a "New sign-in" email with the browser, time and IP address. The first browser
  after sign-up does not. For staff, the email is sent only after the authenticator code.
- **Account & security** (Settings) shows **where you are signed in** (browser, time, IP), with
  **Sign out** for each other device and **Sign out everywhere else**, and **recent sign-ins**
  (last 90 days: sign-ins, wrong passwords, pauses, new devices). Session tokens never reach the
  browser; the page uses session ids only.
- All of this is in the audit trail: `auth.sign_in` (with the device name), `auth.sign_in_failed`,
  `auth.sign_in_paused`, `auth.session_revoked`, `auth.signed_out_everywhere`.

### Staff accounts

- **Invite only.** An admin invites staff from **Staff accounts** in the dashboard and picks
  their roles and departments. The emailed link works once, for 7 days. Only a hash of the
  link's token is stored.
- **Two-step login is required for staff.** At the first sign-in they set up an authenticator
  app (QR code) and get 10 one-time backup codes. Every sign-in after that asks for a code.
  5 wrong codes lock the second step for 15 minutes.
- **Admins can** change roles and departments, switch an account off (signs it out at once)
  and reset two-step login for a lost phone. Admins cannot switch off or reset themselves.
- **Shared computers:** staff are signed out after 10 minutes without activity, and a staff
  session lasts 12 hours at most.
- **The first admin** is invited from the command line, because nobody can sign in yet:

  ```bash
  npm run staff:invite -- --email you@hospital.eu --roles admin
  ```

  It prints the link and also emails it.

### Linking a patient's online account to their hospital record

A new online account is not linked to any hospital record. A person must prove at reception who
they are, so nobody can see someone else's records by typing their name and birth date.

1. **Reception** (`reception` role, **Reception** in the dashboard) finds the patient's record by
   hospital number, or by family name + birth date, or registers a new patient. A second record
   with the same name and birth date is refused.
2. Reception checks a photo ID and makes a **one-time code** (for example `7KQ2M-X9PDA`), printed
   on a slip with a QR code. Only the type of ID is saved, never the document number.
3. The **patient** signs in, opens **My hospital record**, and types the code and their birth date.

Rules:

- A code works **once, for 72 hours**. A new code for the same record stops the old one.
- Only a keyed hash of the code is stored (HMAC with `BETTER_AUTH_SECRET`), so a copy of the
  database does not reveal codes.
- A wrong code and a wrong birth date get the same answer. **5 wrong birth dates** stop the code.
  **5 wrong tries in 24 hours** block linking for that account for the day.
- Staff cannot use a code they made themselves.
- One account per record, one record per account. Family members and carers come later, in a
  separate table.
- The patient gets an email when their record is linked or unlinked. Reception can remove a wrong
  link, with a reason.
- Every search, record view, code, link, unlink and failed try is in the audit trail. Searches
  keep only the kind of search and the number of results, not the names typed.

### Who can open which patient record

Only **doctors and nurses** can open a patient's record (**Patients** in the dashboard). Each
time, the system checks one of these reasons, strongest first:

1. **Care team.** They joined the patient's care team. This lasts until they leave it.
2. **Department.** One of their departments is caring for the patient now. Reception adds and
   ends a department's care on the patient's record at reception. Staff departments are set by
   an admin on **Staff accounts**.
3. **Emergency access ("break the glass").** For any other patient they must choose a reason,
   explain it and confirm. Access lasts **4 hours** and the record shows a red banner. It cannot
   be used to join the care team.

Without one of these, the record does not open. The attempt is logged.

- **Access review** (admins): every emergency access is listed with the reason and how often the
  record was opened. An admin marks it *justified* or *not justified* (a note is required for
  *not justified*). Nobody reviews their own access. Admins see the count on their home page.
- Every opened record is logged with the reason it was allowed (`care_team`, `department` or
  `emergency`). The free-text reasons stay in the `emergency_access` table, not in the audit log.
- Reception can search and register patients but cannot open clinical records. Admins without a
  doctor or nurse role cannot either.
- Browser tab titles never show a patient's name.

### Patient profile and privacy (GDPR)

- **My profile** (patients): phone, home address, preferred language and an emergency contact.
  An address and an emergency contact must be complete. Reception and the doctors and nurses who
  can open the record see these details on the record. The audit log says which parts changed
  (`phone`, `address`, …), never the values.
- **Change email** (Account & security, patients only): the current address must confirm first,
  then the new one. Afterwards the old address gets a "your email was changed" email. Staff emails
  are changed by an admin. Asking for an address that already has an account looks the same as
  any other request.
- **Privacy & my data** (everyone):
  - **Who opened my record** (patients with a linked record): each view in the last 12 months
    with the role, department and reason, never the staff member's name. Views by the same person
    for the same reason within an hour show as one line. Emergency access is marked.
  - **Download my data**: one JSON file (`/api/account/export`) with the account, contact
    details, hospital record details, who opened the record, sign-ins and devices. Staff work
    on patient records is not part of it. The download is logged.
  - **Delete my account** (patients only): needs the password. The account is closed at once
    (signed out everywhere) and deleted for good after **7 days**. Signing in before then cancels
    it. Then the login, contact details, devices and sign-in data are deleted, and the hospital
    record is unlinked but kept, as the law requires. Audit rows stay; they hold ids only.
- **Housekeeping** runs every hour inside the server (`src/instrumentation.ts`) and finishes due
  deletions and removes expired sessions and links. With several servers, or for a fixed time,
  run `npm run data:housekeeping` from a scheduler as well; it is safe to run twice. It also sends
the visit reminders that are due.

Still open (needs the lawyer / DPO): how long audit rows and the IP addresses in them are kept,
and the final privacy notice text.

If an email cannot be sent, the person still sees "check your inbox" (so the page reveals
nothing), and the server logs `Email not sent`. Watch for that line in production.

### Appointments

Rules live in `src/config/booking.ts` (time zone, 60 days ahead, 2 hours notice, 48-hour change
limit, at most 4 upcoming visits, reminder 24 hours before). Times are stored in UTC and shown in
the hospital's time zone (`Europe/Berlin`; change `HOSPITAL_TIME_ZONE` there).

- **Doctors** set their weekly hours, visit length (15–60 minutes) and days off under
  **My schedule**, and their public page (name, job title, about, languages, qualifications,
  photo) under **My public profile**. The page is shown on `/doctors`, and open for booking,
  only after they switch it on. Admins can do all of this for any doctor under **Doctors**.
  Photos are made again on the server (WebP, 800×1000), which drops camera and location data.
- **Patients** with a confirmed email book from the doctor's page (`/doctors/<name>`): department,
  day, time and an optional reason. They don't need a linked hospital record; reception links it
  at the first visit, and the visits follow the record. Under **My appointments** they can move or
  cancel online until 48 hours before; after that the page shows the phone number.
- **No double booking**: the server only accepts a free time, and the database refuses two
  visits that overlap for one doctor or one patient (PostgreSQL exclusion constraints in the
  `booking` migration; needs the `btree_gist` extension, which the migration turns on).
- **Reception** sees each day's visits under **Visits**, checks patients in, marks "did not
  come", and can cancel with a reason. A doctor can cancel their own visits the same way.
- **Emails** (booked, moved, cancelled, reminder) give only the date, time and reference, never
  the doctor, department or reason. They are sent after the response, so a slow mail server never
  keeps the patient waiting. Reminders go out from the hourly housekeeping.
- Changing hours or adding days off never cancels booked visits; the doctor is told how many
  visits no longer fit, so they can cancel them and the patients are told.
- When an account is deleted, its upcoming visits are cancelled; visits without a hospital record
  go with the account, the others stay with the record.

Not built yet: video visits, booking by reception for a patient on the phone, waiting lists, and
fees or payment.

### Visit notes

Doctors and nurses write notes on the patient record (`/dashboard/patients/<record>`), in four
parts: summary, diagnosis, treatment and advice, next steps (`src/config/notes.ts`).

- **Who writes and reads**: any doctor or nurse who may open the record (care team, department
  or emergency access). A note is about a checked-in visit of the last 60 days, or about no
  visit (for example a phone call); then it belongs to one of the author's departments.
- **Drafts** are seen only by their author, who can change or delete them.
- **Signing** shares the note with the patient at once, under **My visit notes**
  (`/dashboard/records`). The patient gets an email that a note is ready, never what it says.
  Signing needs a summary.
- **Signed notes never change.** The database refuses any change or delete of a signed note or a
  correction (triggers in the `visit_notes` migration). The author fixes mistakes with a dated
  correction below the note; the patient sees it and gets an email.
- Patients see notes only after their account is linked to their record. "Download my data"
  includes the signed notes and corrections.
- The audit trail has every draft save, signing, correction and deleted draft, with ids only,
  never the text.

Code: `src/server/notes/`, `src/components/notes/`, rules and form checks in `src/lib/notes/`.

### Secure messages

Text messages between a patient and a department (`/dashboard/messages`, rules in
`src/config/messages.ts`).

- **Patients** need their account linked to their hospital record (ID checked at reception).
  They write to a department that cares for them now, or that they had a visit with in the
  last year or booked ahead. The server checks this, not only the form.
- **Doctors and nurses** see a department inbox: "Waiting for answer", "All open" and "Done".
  Every doctor and nurse of the department can read and answer; other departments cannot open
  the conversation. They can also write to a patient from the record (care team or department
  access, not emergency access), when the patient has a linked account.
- **Emails** to the patient say only that a message is waiting, never the department, subject or
  text. Staff are not emailed; the inbox shows what waits. An open conversation looks for new
  messages every 30 seconds.
- **"Mark as done"** closes a conversation; anyone writing opens it again.
- **Messages never change.** The database refuses any change or delete (trigger in the
  `secure_messages` migration). When a patient's online account is deleted, the messages stay
  with the hospital record; only the link to the account is cleared.
- Limits per patient: 20 messages an hour and 5 new conversations a day.
- "Download my data" includes all conversations. The audit trail logs starts, messages, staff
  views (once per half hour) and "done", with ids only, never the text.

Code: `src/server/messages/`, `src/components/messages/`, rules in `src/lib/messages/`.

### Family access

A family member or carer can see a patient's record, and act for them if the patient allows it
(`/dashboard/family`, rules in `src/config/family.ts`).

- **Two levels**, chosen per person: "see only" (visits, visit notes, messages) or "see and act"
  (also book and cancel visits and write messages; always shown as done by them, and logged).
- **Patients invite online** (16 and older, with a linked record): an email with a link that
  works for 7 days, only for an account with that email address. Up to 5 people per record.
- **Reception sets it up** for children and for adults who cannot do it themselves, after
  checking the family member's ID and the proof (birth certificate, court order, power of
  attorney). For a child under 16 it ends by itself on the 16th birthday.
- **Ending**: the patient (for access they gave), reception, or the family member themselves.
  When the patient deletes their account, the access they gave ends; access set up by
  reception stays with the record. A deleted family member's access ends.
- **Booking for someone**: the doctor's page asks "Who is the visit for?". The visit goes on the
  person's record (and their account, if they have one); both get an email. Moving is not
  offered: cancel and book again.
- **Transparency**: the patient sees who has access, since when, and when each person last
  opened the record. The data download lists it too. Emails never contain health details.

Code: `src/server/family/`, `src/components/family/`, rules in `src/lib/family/`.

### Lab tests and results

Doctors and nurses order lab tests on the patient record, the lab enters the values, and a
doctor releases them to the patient (test list and normal ranges in `src/config/lab.ts`).

- **Order**: doctors and nurses with access to the record choose tests from a fixed list
  (blood count, glucose, cholesterol, kidney, liver, CRP, thyroid …), can mark them urgent and
  add a note for the lab. They can cancel an order until the lab finishes it.
- **Lab** (new staff role `lab`): `/dashboard/lab-queue` lists open orders, urgent first. The lab
  sees the patient's name, birth date and hospital number to match the sample; opening an order
  is logged and shows in the patient's "Who opened my record". Values can be saved and changed
  until the lab finishes; then the database refuses any change. The lab can also cancel an order
  it cannot do, with a reason.
- **Release**: values outside the normal range are marked high or low. Doctors release a result
  with an optional comment (`/dashboard/results` or the record). Nurses see results but do not
  release them. Results nobody released are shown to the patient after 7 days (housekeeping).
- **Patients and family members** see released results under "My lab results"; open orders
  are listed without values. Emails say only that a result is ready, never the values.
- The normal ranges are common adult ranges for a start. **Check them with your lab** before
  real use: each lab has its own, and some depend on sex or age.

### Prescriptions

Doctors prescribe medicines on the patient record; the hospital pharmacy hands them out
(medicine list in `src/config/medicines.ts`).

- **Prescribe**: doctors with access to the record choose a medicine from a fixed list (name,
  strength and form are copied into the prescription), write how to take it, the amount and how
  many repeats (0–6) the patient may ask for. Nurses see prescriptions but do not change them.
  What was prescribed never changes (database trigger); a doctor can only stop a medicine, with
  a reason the patient sees. Open hand-outs are cancelled with it.
- **Pharmacy** (role `pharmacist`): `/dashboard/rx-queue` lists hand-outs waiting, oldest first.
  The pharmacist checks the person's ID and marks it handed out, or not (with a reason).
  Opening a hand-out is logged and shows in the patient's "Who opened my record".
- **Repeats**: the patient (or a family member with "see and act") asks for a repeat under
  "My medicines" after the first hand-out. A doctor approves it (it goes to the pharmacy) or
  declines it with a reason. The database allows one open hand-out per prescription and never
  more repeats than allowed, also when two requests come at once.
- Emails never name the medicine. Replace the starting list with the hospital formulary,
  checked by a pharmacist, before real use. Interaction checks are not built yet.

Code: `src/server/prescriptions/`, `src/components/prescriptions/`, rules in `src/lib/prescriptions/`.

### Allergies and alerts

Allergies and alerts are shown at the top of the patient record (lists in
`src/config/allergies.ts`).

- **Allergies**: doctors and nurses with access add one from a list of groups (penicillins,
  NSAIDs, peanuts, latex …) or type another one, with the reaction and how bad it is. It is on
  the record at once. Patients (and family members with "see and act") report allergies under
  "My hospital record"; a reported allergy already counts for the medicine check and shows on
  the record as "reported by the patient". Doctors and nurses confirm it (and may correct the
  reaction and severity) or do not add it, with a reason the patient sees. Reported allergies
  waiting for a check are listed on `/dashboard/patients`.
- **Removing**: a confirmed allergy can be removed with a reason (for example a negative test).
  Nothing is deleted, and what an allergy is never changes (database trigger); one active entry
  per allergy and patient.
- **Checked**: "Checked with the patient" saves when the list was last gone through; with an
  empty list the record shows "No known allergies".
- **Prescribing**: each medicine in `src/config/medicines.ts` names its allergy groups. When a
  doctor picks a medicine that matches an allergy (also a typed-in allergy that names the
  medicine), a red warning shows and the doctor must write why to prescribe it anyway. The
  reason is saved with the prescription. Approving a repeat needs a reason too when an allergy
  was added later. The pharmacy sees the allergies and the reasons on each hand-out.
- **Alerts**: doctors and nurses add and end alerts from a fixed list (pregnant, takes blood
  thinners, fall risk, needs an interpreter …) with an optional note. They show on the record,
  above the prescribing form, and to the patient.
- The audit trail has ids only (`allergy.added`, `allergy.reported`, `allergy.confirmed`,
  `allergy.not_confirmed`, `allergy.removed`, `allergy.checked`, `alert.added`, `alert.ended`).
  The data download includes allergies, alerts and checks. A pharmacist should check the allergy
  groups and the medicine links before real use.

Code: `src/server/allergies/`, `src/components/allergies/`, rules in `src/lib/allergies/`.

### Vital signs

Doctors and nurses record vital signs in the "Vital signs" panel of the patient record (limits
and texts in `src/config/vitals.ts`).

- **A set**: breathing rate, SpO2 (and "on oxygen"), blood pressure, pulse, how awake (ACVPU),
  temperature, weight and pain; at least one value. Values outside sane limits are refused as
  typing mistakes (also by the database). A set measured earlier can be typed in up to 24 hours
  later (hospital time).
- **NEWS2**: when a set has every value it needs, the app works out the NEWS2 score (SpO2 scale 1;
  scale 2 is not built yet) and its band. The form shows the score while typing. A score of 5 or
  more, or one value scoring 3, puts the patient on "Warning scores to review" on
  `/dashboard/patients` (and a count on the staff home page) until a doctor clicks "I have seen
  the patient". After saving, the nurse gets a message to call the doctor: the list does not
  replace a call.
- **Patients and family members** see the values and charts under "My vital signs"
  (`/dashboard/vitals`) and on the family page, but not the score.
- **Mistakes**: a wrong set is marked "entered in error" with a reason. It stays visible, crossed
  out, and leaves the charts and the score. Nothing is deleted or changed (database trigger).
- The audit trail has ids only (`vitals.recorded`, `vitals.entered_in_error`, `vitals.reviewed`).
  The data download includes the vital signs (without the score). The ward team should check the
  limits and the review rule against the hospital's escalation policy before real use.

Code: `src/server/vitals/`, `src/components/vitals/`, rules in `src/lib/vitals/`.

### Hospital stays and handover

Admins set up wards and beds on `/dashboard/wards`. Each ward belongs to one department (which
never changes). A bed can be closed for a while (cleaning, repair, infection control) or removed
for good, but only while it is empty; a ward closes only when nobody is in it.

- **Admission**: a doctor admits a patient from the "Hospital stay" panel of the record: ward, bed
  (or "waiting for a bed") and the reason (staff only). The ward's department starts caring for the
  patient, so its doctors and nurses can open the record. One open stay per patient and one
  patient per bed (database rules, safe when two people click at once).
- **Beds**: doctors and nurses give and change beds on the record or on the ward board
  (`/dashboard/ward`). Nurses move patients within the department; moving to another department's
  ward is a doctor's decision. Every change is kept.
- **Discharge**: a doctor discharges (home, another hospital, care home, somewhere else) and can
  also end the department's care. An admission made by mistake is cancelled with a reason: staff
  see it crossed out, patients do not see it.
- **Discharge letter**: a visit note linked to the stay (one per stay, doctors only), written with
  the visit notes form ("About: Discharge letter …"). It can be signed before or after the
  discharge; the patient gets the usual "note ready" email.
- **Handover** (`/dashboard/handover`, nurses): an SBAR note per patient (every save is kept).
  At the end of the shift the nurse hands the ward to a named nurse of the same department, who
  confirms. The handover keeps the patients and their SBAR as they were; it can be withdrawn
  until it is confirmed. Opening the page counts as looking at each patient's record (logged once
  per half hour).
- **Reception** sees who is in which ward and bed on `/dashboard/ward` (no clinical details).
- **Patients and family members** see the department, the wards and the dates, and the discharge
  letter once signed; not the bed, the reason or the handover notes. The data download includes
  the stays.
- Nothing is deleted (database triggers). Audit events have ids only (`stay.*`, `ward.*`,
  `sbar.saved`, `handover.*`). Medication rounds are not built yet.

Code: `src/server/stays/`, `src/components/stays/`, rules in `src/lib/stays/`.

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app with live reload |
| `npm run build` / `npm start` | Production build, then run it |
| `npm run lint` | Check code style |
| `npm run typecheck` | Check TypeScript types |
| `npm test` | Run the unit tests |
| `npm run e2e:build` / `npm run e2e` | Real-mode build, then the browser tests (see [Tests](#tests)) |
| `npm run services:up` / `services:down` | Start / stop the database and mail inbox |
| `npm run db:migrate -- --name <change>` | After editing `prisma/schema.prisma`: make and apply a migration |
| `npm run db:deploy` | Apply migrations on a server (no new ones are made) |
| `npm run db:studio` | Browse the database in the browser |
| `npm run staff:invite -- --email <email> --roles admin` | Invite a staff member from the command line (first admin) |
| `npm run data:housekeeping` | Run the clean-up once (account deletions that are due, expired sessions, visit reminders). The server also runs it every hour |

## Tests

- **Unit tests** (`npm test`, Vitest): rules such as free times, who may open a record,
  the access log and email texts. They need nothing else running. Files: `src/**/*.test.ts`.
- **Browser tests** (Playwright, folder `e2e/`): real people's paths through the real mode,
  in a real browser, with the database and the email inbox. For example: sign up and confirm
  the email, staff join with two-step login, reception links a record, a doctor sets hours,
  two patients book the same time at once, account deletion after 7 days.

Run the browser tests:

```bash
npm run services:up          # database + mail inbox
npm run db:deploy            # tables
npm run e2e:build            # build in real mode (needs BETTER_AUTH_SECRET in .env)
npx playwright install chromium   # once: the test browser
npm run e2e                  # starts the app on port 3131 and runs every file in e2e/
```

- `NEXT_PUBLIC_SITE_URL` in `.env` must be the address the tests open
  (`http://localhost:3131`), or sign-in refuses the requests.
- The tests add accounts with unique names to the database in `.env`. They refuse to run
  against a database that is not on this computer. Never point them at a live one.
- `npx playwright test e2e/booking.spec.ts` runs one file. `npm run e2e:report` shows the
  last report, with a screenshot and a step-by-step trace of each failed test.
- No test browser download? Use an installed Chrome:
  `E2E_CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" npm run e2e`.
- Sign-up and new passwords are checked against "Have I Been Pwned", so the tests need the
  internet.

GitHub runs all of this on every pull request and on pushes to `staging` and `master`
(`.github/workflows/ci.yml`): lint, types, unit tests and the demo build; the browser tests
against PostgreSQL and Mailpit; and a Docker build of the whole stack in real mode.

## Put it online for free

[docs/deploy-free.md](docs/deploy-free.md) puts the real mode online with free services:
Vercel (app, Frankfurt region), Neon (database, Frankfurt) and Brevo (email). The demo keeps
its own Vercel project; the real mode gets a second one from the same repository. Each merge
into `master` goes live: Vercel's production build first applies new migrations
(`scripts/migrate-before-build.mjs`), and GitHub runs the clean-up every hour
(`.github/workflows/housekeeping.yml`). Vercel's free plan is for non-commercial use, so
it suits a test version; the hospital's lawyer or DPO must approve the services before
real patient data.

Settings for any live server (see `.env.example`):

- `CRON_SECRET`: lets a scheduler run the clean-up (`POST /api/cron/housekeeping`); the
  app's own timer then stays off.
- `MIGRATE_DATABASE_URL` (Vercel): the direct database string for migrations.
- `CLIENT_IP_HEADER`: the header with the visitor's IP behind another proxy (Cloudflare:
  `cf-connecting-ip`). Not needed on Vercel.
- `NEXT_PUBLIC_TEST_VERSION=true`: a banner asks people not to enter real health information.

## Run the whole app in Docker

```bash
docker compose --profile app up -d --build
```

This builds the app, runs the migrations once, then starts the app on
http://localhost:3000. To build it in real mode, set `NEXT_PUBLIC_DEMO_MODE=false` and
`BETTER_AUTH_SECRET` in `.env` first. Docker checks the app's health every 30 seconds
(`/api/health`: the server answers and reaches the database).

One-off jobs run in the `tasks` image, with the same settings as the app:

```bash
# The first admin (prints the invite link and emails it)
docker compose --profile tools run --rm tasks npm run staff:invite -- --email anna@hospital.eu --roles admin
# The clean-up, for example from a nightly scheduler
docker compose --profile tools run --rm tasks
```

## Folders

| Folder | What is inside |
|---|---|
| `src/app` | Pages and API routes (Next.js App Router) |
| `src/components` | UI pieces, grouped by area |
| `src/config` | Departments, navigation, site details, demo switch |
| `src/data`, `src/store` | Demo data and demo browser storage. They are replaced part by part. |
| `src/server` | Code that runs only on the server: settings, database, sign-in, email, audit trail |
| `src/components/account`, `src/components/auth/account` | Real-mode dashboard and account forms |
| `src/lib/triage` | The "Find my department" chatbot |
| `prisma` | Database schema and migrations |

## The chatbot

"Find my department" works without an AI key, in test mode with fake replies. To use the
real AI, set `ANTHROPIC_API_KEY` (Claude) or `GEMINI_API_KEY` (Google Gemini) in `.env`.
Claude is used when both are set. `GEMINI_MODEL` picks another Gemini model (default
`gemini-3.8-flash`). `TRIAGE_MODE=test` forces test mode.

For Gemini, use a key from a Google project with billing on: Google's terms allow only its
paid service for apps used in the EU, and only the paid service keeps prompts out of
Google's product training. The emergency word check still runs before the AI on every
message.

## Health data

This app will hold health data from people in the EU. Under GDPR this is special category
data. Before real patients use it, the hospital needs a privacy policy, a data protection
impact assessment (DPIA), hosting in the EU and a review by a lawyer or data protection
officer.
