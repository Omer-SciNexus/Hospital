# Put the app online for free

This puts the real mode online with free services. The data stays in the EU (Frankfurt).
It takes about 30 minutes the first time. After that, every merge into `master` goes
live by itself.

| Part | Service | Free plan limits |
|---|---|---|
| App | [Vercel](https://vercel.com/docs/plans/hobby) Hobby, region Frankfurt (`fra1`) | Non-commercial use only |
| Database | [Neon](https://neon.com/pricing), Frankfurt | 1 GB |
| Email | [Brevo](https://www.brevo.com/free-smtp-server) (France) | 300 emails a day |
| Hourly clean-up | GitHub Actions | Free for public repositories |

> **Read this first.** Free plans have no uptime promise. Vercel's free plan is for
> non-commercial use, and Vercel and Neon are US companies (with servers in Frankfurt).
> That is fine for a **test version** with made-up data. Before real patients use it, the
> hospital's lawyer or DPO must approve the services (data processing agreements, a risk
> check for health data), and the hospital needs Vercel's paid plan. Until then keep the
> test-version banner on (`NEXT_PUBLIC_TEST_VERSION=true`).

The demo stays as it is, in its own Vercel project. The real mode gets a **second**
Vercel project from the same repository.

## 1. Database: Neon

1. In Neon, open your project. Check its region is **AWS Europe Central 1 (Frankfurt)**.
   The region can't be changed: if it is another one, make a new project in Frankfurt
   (Postgres 17).
2. Click **Connect**. You need two connection strings:
   - **Direct**: switch **Connection pooling** off. Copy the string.
     → `MIGRATE_DATABASE_URL`
   - **Pooled**: switch **Connection pooling** on (the host name now has `-pooler`).
     Copy it, and in it change `sslmode=require` to `sslmode=verify-full`.
     → `DATABASE_URL`

Keep both strings secret: they contain the database password.

## 2. Email: Brevo

1. **Senders, domains & dedicated IPs → Senders → Add a sender**: your name and the email
   address the emails should come from. Open the email Brevo sends you and confirm it.
2. **SMTP & API → SMTP → Generate a new SMTP key**. Note these three values:
   - **Login** (looks like `xxxx@smtp-brevo.com`) → `SMTP_USER`
   - the **SMTP key** → `SMTP_PASSWORD`
   - your confirmed sender → `MAIL_FROM`, written like `Aurelia Hospital <you@example.com>`

Tip: emails from a Gmail address sent through Brevo can land in spam. A domain of your
own fixes that later (Brevo shows the DNS records to add).

## 3. Two random secrets

In a terminal, run this **twice** and keep both results:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- the first → `BETTER_AUTH_SECRET` (signs sign-in cookies)
- the second → `CRON_SECRET` (protects the hourly clean-up)

## 4. App: a second Vercel project

1. In Vercel: **Add New → Project** → import this repository again.
2. **Project Name**: `aurelia-hospital-live`. The address will be
   `https://aurelia-hospital-live.vercel.app` (if Vercel shows a different one, use that
   one below).
3. Leave Framework (Next.js), Build Command and Output as they are.
4. Open **Environment Variables**. Copy this block into a text editor, fill in your values,
   then paste the whole block into the first **Key** field (Vercel splits it by itself):

   ```
   NEXT_PUBLIC_DEMO_MODE=false
   NEXT_PUBLIC_TEST_VERSION=true
   NEXT_PUBLIC_SITE_URL=https://aurelia-hospital-live.vercel.app
   DATABASE_URL=<Neon pooled string, with sslmode=verify-full>
   MIGRATE_DATABASE_URL=<Neon direct string>
   BETTER_AUTH_SECRET=<first random secret>
   CRON_SECRET=<second random secret>
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_USER=<Brevo login>
   SMTP_PASSWORD=<Brevo SMTP key>
   MAIL_FROM=Aurelia Hospital <you@example.com>
   TRIAGE_MODE=test
   ```

   `TRIAGE_MODE=test` keeps "Find my department" on fixed example replies. For the real
   AI, see [The chatbot's AI](#the-chatbots-ai) below.

   Then delete the text file.
5. **Deploy**. The build first creates the database tables in Neon (you see
   "Applying database migrations" in the build log), then builds the app. About 5 minutes.
6. Open `https://aurelia-hospital-live.vercel.app/api/health`. It should show
   `"status":"ok","demoMode":false,"database":"ok"`.
   - Is the address different? Change `NEXT_PUBLIC_SITE_URL` in **Settings → Environment
     Variables**, then **Deployments → ⋯ → Redeploy** (sign-in only works on the address
     the app was built for).

Then one setting in this new project: **Settings → Build and Deployment → Ignored Build
Step** → **Only build production** → **Save**. Branches and pull requests then make no
test copies that would use the live database. Only `master` (the repository's main
branch) goes live.

The app runs in Frankfurt because of `vercel.json` (`"regions": ["fra1"]`). You can check
it under **Settings → Functions → Function Region**.

## 5. GitHub: the hourly clean-up

The clean-up deletes accounts after their 7 days, sends visit reminders and removes
expired sessions. On Vercel the app can't run a timer itself, so GitHub calls it every hour.

In the repository on GitHub: **Settings → Secrets and variables → Actions**.

1. Tab **Variables → New repository variable**: `APP_URL` =
   `https://aurelia-hospital-live.vercel.app` (no `/` at the end).
2. Tab **Secrets → New repository secret**: `CRON_SECRET` = the same second secret as in
   Vercel.
3. Check it: **Actions → Housekeeping → Run workflow**. The run should end green and show
   `{"ok":true,…}`.

## 6. The first admin

Staff accounts are made only by invite. The first one is made from your computer:

1. In the project folder, make a file `.env.local` (it is never committed) with:
   ```
   NEXT_PUBLIC_DEMO_MODE=false
   NEXT_PUBLIC_SITE_URL=https://aurelia-hospital-live.vercel.app
   DATABASE_URL=<Neon direct string>
   BETTER_AUTH_SECRET=<first random secret>
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_USER=<Brevo login>
   SMTP_PASSWORD=<Brevo SMTP key>
   MAIL_FROM=Aurelia Hospital <you@example.com>
   ```
2. Run `npm run staff:invite -- --email you@example.com --roles admin`.
   The invite arrives by email (the link is also printed).
3. **Delete `.env.local`** afterwards, so your computer goes back to the local database.
4. Open the link, choose a password, set up two-step login with an authenticator app.
   Invite everyone else from **Staff accounts** in the app.

## The chatbot's AI

"Find my department" uses Google Gemini when `GEMINI_API_KEY` is set.

1. In [Google AI Studio](https://aistudio.google.com/apikey), create an API key, and turn on
   billing for its project (Google's free tier is not allowed for apps used in the EU).
2. In Google Cloud Billing, set a budget with an email alert, for example 10 €.
3. In Vercel: add `GEMINI_API_KEY` (mark it Sensitive), delete `TRIAGE_MODE`, then Redeploy.

The app caps AI use at 500 messages a day per server. If the key fails, the chat shows the
hospital phone number; emergency words are still caught before the AI.

## How it runs from now on

- **Going live**: merge into `master`. Vercel builds it: new migrations go to Neon first,
  then the new version replaces the old one. Vercel does not wait for GitHub's checks, so
  merge into `master` only after CI is green on the pull request. Database changes must
  keep working with the version still running, because migrations run first.
- **Going back**: Vercel → **Deployments** → an older one → **⋯ → Promote**. (Database
  changes are not undone.)
- **Clean-up**: GitHub runs it every hour. GitHub pauses scheduled workflows after 60 days
  without any change in the repository; **Actions → Housekeeping → Enable** turns it on
  again.
- **Backups**: Neon's free plan can restore the database only a few hours back. Before
  real data, use a plan with longer backups, or add a nightly copy.
- **Logs**: Vercel → project → **Logs**. They hold no personal data.

## If something goes wrong

| What you see | What to do |
|---|---|
| Build fails: "MIGRATE_DATABASE_URL is not set" | Add it in Settings → Environment Variables, then Redeploy |
| Build fails at "Applying database migrations" | Check `MIGRATE_DATABASE_URL` is Neon's **direct** string |
| `/api/health` says `"database":"down"` | Check `DATABASE_URL` (the **pooled** string, `sslmode=verify-full`) |
| A page shows an error, logs say "… is required" | A variable is missing in Vercel. Add it, then Redeploy |
| Sign-in says the request is not allowed | `NEXT_PUBLIC_SITE_URL` is not the address you open. Fix it and Redeploy |
| Housekeeping run fails with 401 | `CRON_SECRET` in GitHub and in Vercel are not the same |
| Housekeeping run fails with 404 | `CRON_SECRET` is missing in Vercel, or `APP_URL` is wrong |
| No emails arrive | Look in spam; check the sender is confirmed in Brevo and the SMTP values |
