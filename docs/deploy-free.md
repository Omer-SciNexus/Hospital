# Put the app online for free

This puts the real mode online with free services. All of them keep the data in the EU
(Frankfurt). It takes about 45 minutes the first time. After that, every merge into
`master` goes live by itself.

| Part | Service | Free plan limits |
|---|---|---|
| App | [Render](https://render.com/docs/free), Frankfurt | Sleeps after 15 minutes without visitors; the next visitor waits about 1 minute |
| Database | [Neon](https://neon.com/pricing), Frankfurt | 1 GB |
| Email | [Brevo](https://www.brevo.com/free-smtp-server) (France) | 300 emails a day |
| Building, clean-up | GitHub Actions | Free for public repositories |

> **Read this first.** Free plans have no uptime promise, and Render and Neon are US
> companies (with servers in Frankfurt). That is fine for a **test version** with made-up
> data. Before real patients use it, the hospital's lawyer or DPO must approve the
> services (data processing agreements, a risk check for health data). Until then keep
> the test-version banner on (`TEST_VERSION` = `true`, step 3).

You need an email address you can read, for example a Gmail address. You will make
three accounts: Neon, Brevo and Render.

## 1. Database: Neon

1. Sign up at https://neon.com (free, no card).
2. **Create project**. Name: `aurelia`. Postgres version: 17. **Region: AWS Europe Central 1 (Frankfurt)**.
3. On the project page, click **Connect**. You need two connection strings:
   - **Direct**: switch **Connection pooling** off. Copy the string. → this is
     `PROD_DATABASE_URL` (step 3).
   - **Pooled**: switch **Connection pooling** on (the host name now has `-pooler`).
     Copy it, and in it change `sslmode=require` to `sslmode=verify-full`. → this is
     `DATABASE_URL` for Render (step 5).

Keep both strings secret: they contain the database password.

## 2. Email: Brevo

1. Sign up at https://www.brevo.com (free plan).
2. **Senders, domains & dedicated IPs → Senders → Add a sender**: your name and the email
   address the emails should come from. Open the email Brevo sends you and confirm it.
3. **SMTP & API → SMTP → Generate a new SMTP key**. Note these three values:
   - **Login** (looks like `xxxx@smtp-brevo.com`) → `SMTP_USER`
   - the **SMTP key** → `SMTP_PASSWORD`
   - your confirmed sender → `MAIL_FROM`, written like `Aurelia Hospital <you@example.com>`

Tip: emails from a Gmail address sent through Brevo can land in spam. A domain of your
own fixes that later (Brevo shows the DNS records to add).

## 3. GitHub: settings for building and the clean-up

In the repository on GitHub: **Settings → Secrets and variables → Actions**.

1. Make a random secret for the clean-up. In a terminal:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   Keep it for step 5 too.
2. Tab **Variables → New repository variable**:
   - `APP_URL` = `https://aurelia-hospital.onrender.com` (no `/` at the end).
     If Render later gives a different address (step 5), change this.
   - `TEST_VERSION` = `true`
3. Tab **Secrets → New repository secret**:
   - `PROD_DATABASE_URL` = the **direct** Neon string (step 1)
   - `CRON_SECRET` = the random secret from point 1

## 4. GitHub: build the first image

1. **Actions → Deploy → Run workflow** (branch `master`).
   It builds the image (about 10 minutes), creates the database tables in Neon, and ends
   with the note "Image ready … Create the Render service". That is expected.
2. Make the image public, so Render can download it: on the repository's main page, under
   **Packages**, open `hospital` → **Package settings** → **Change visibility → Public**.
   The image holds no secrets: they are set in Render, not built in.

## 5. App: Render

1. Sign up at https://render.com (free plan, sign in with GitHub is easiest).
2. **New → Blueprint** → choose this repository. Render reads `render.yaml` and shows the
   service `aurelia-hospital` (free plan, Frankfurt).
3. Fill in the values it asks for:
   - `DATABASE_URL` = the **pooled** Neon string with `sslmode=verify-full` (step 1)
   - `CRON_SECRET` = the same random secret as in GitHub (step 3)
   - `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` = from Brevo (step 2)
4. **Apply**. When it says **Live**, open the address at the top of the page.
   - Is the address not `https://aurelia-hospital.onrender.com`? Then change the
     `APP_URL` variable in GitHub to the real address and run **Actions → Deploy** again
     (sign-in only works on the address the image was built for).
5. In the service: **Settings → Deploy Hook → copy**. In GitHub add the secret
   `RENDER_DEPLOY_HOOK` with that address. From now on GitHub updates Render after each
   merge into `master`.

Check: `https://<your-app>.onrender.com/api/health` shows
`"status":"ok","demoMode":false,"database":"ok"`.

## 6. The first admin

Staff accounts are made only by invite. The first one is made from your computer:

1. In the project folder, make a file `.env.local` (it is never committed) with:
   ```
   NEXT_PUBLIC_DEMO_MODE=false
   NEXT_PUBLIC_SITE_URL=https://aurelia-hospital.onrender.com
   DATABASE_URL=<the direct Neon string>
   BETTER_AUTH_SECRET=<Render → Environment → BETTER_AUTH_SECRET → reveal>
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_USER=<from Brevo>
   SMTP_PASSWORD=<from Brevo>
   MAIL_FROM=<from Brevo>
   ```
2. Run `npm run staff:invite -- --email you@example.com --roles admin`.
   The invite arrives by email (the link is also printed).
3. **Delete `.env.local`** afterwards, so your computer goes back to the local database.
4. Open the link, choose a password, set up two-step login with an authenticator app.
   Invite everyone else from **Staff accounts** in the app.

## How it runs from now on

- **Going live**: merge into `master`. CI checks everything, then **Deploy** builds the
  image, applies new migrations to Neon and updates Render. It waits until the new
  version answers. Database changes must keep working with the version still running,
  because migrations run first.
- **Clean-up** (account deletions after 7 days, visit reminders, expired sessions): the
  **Housekeeping** workflow calls the app every hour. GitHub pauses scheduled workflows
  after 60 days without any change in the repository; **Actions → Housekeeping → Enable**
  turns it on again.
- **Backups**: Neon's free plan can restore the database only a few hours back. Before
  real data, use a plan with longer backups, or add a nightly copy.
- **Sleeping app**: the first visitor after 15 quiet minutes waits about a minute. The
  hourly clean-up wakes it too. Render's smallest paid plan keeps it awake.
- **Logs**: Render → service → **Logs**. They hold no personal data.

## If something goes wrong

| What you see | What to do |
|---|---|
| Deploy fails at "Apply database migrations" | Check `PROD_DATABASE_URL` is Neon's **direct** string |
| Render can't download the image | Make the `hospital` package public (step 4.2) |
| `/api/health` says `"database":"down"` | Check Render's `DATABASE_URL` (the **pooled** string) |
| The app stops at start with "… is required" | A setting is empty in Render → Environment |
| Sign-in says the request is not allowed | `APP_URL` in GitHub is not the address you open. Fix it and run Deploy again |
| No emails arrive | Look in spam; check the sender is confirmed in Brevo and the SMTP values |
