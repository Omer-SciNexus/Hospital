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
| Sign-in | Any email works, or pick a role | Closed until real accounts are ready |
| Dashboards | All screens, made-up data | Closed until each part is ready |
| Data | Saved only in the visitor's browser | Saved in PostgreSQL |
| Database | Optional | Required |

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

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app with live reload |
| `npm run build` / `npm start` | Production build, then run it |
| `npm run lint` | Check code style |
| `npm run typecheck` | Check TypeScript types |
| `npm test` | Run the tests |
| `npm run services:up` / `services:down` | Start / stop the database and mail inbox |
| `npm run db:migrate -- --name <change>` | After editing `prisma/schema.prisma`: make and apply a migration |
| `npm run db:deploy` | Apply migrations on a server (no new ones are made) |
| `npm run db:studio` | Browse the database in the browser |

## Run the whole app in Docker

```bash
docker compose --profile app up -d --build
```

This builds the app, runs the migrations once, then starts the app on
http://localhost:3000. To build it in real mode, set `NEXT_PUBLIC_DEMO_MODE=false` in `.env`
first.

## Folders

| Folder | What is inside |
|---|---|
| `src/app` | Pages and API routes (Next.js App Router) |
| `src/components` | UI pieces, grouped by area |
| `src/config` | Departments, navigation, site details, demo switch |
| `src/data`, `src/store` | Demo data and demo browser storage. They are replaced part by part. |
| `src/server` | Code that runs only on the server: settings, database |
| `src/lib/triage` | The "Find my department" chatbot |
| `prisma` | Database schema and migrations |

## The chatbot

"Find my department" works without an AI key, in test mode with fake replies. To use the
real AI, set `ANTHROPIC_API_KEY` in `.env`. `TRIAGE_MODE=test` forces test mode.

## Health data

This app will hold health data from people in the EU. Under GDPR this is special category
data. Before real patients use it, the hospital needs a privacy policy, a data protection
impact assessment (DPIA), hosting in the EU and a review by a lawyer or data protection
officer.
