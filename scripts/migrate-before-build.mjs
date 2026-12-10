// Runs at the start of every `npm run build` (see package.json).
//
// On Vercel's production build of the real mode, it first applies new database migrations
// to the live database, so the new version never starts against old tables.
// Everywhere else (your computer, CI, Docker, preview builds, the demo) it does nothing.
//
// Needs MIGRATE_DATABASE_URL: Neon's DIRECT connection string. The app itself uses the
// pooled one (DATABASE_URL), but migrations need a direct connection.
import { spawnSync } from "node:child_process";

const liveBuild = process.env.VERCEL_ENV === "production" && process.env.NEXT_PUBLIC_DEMO_MODE === "false";
if (!liveBuild) process.exit(0);

const url = process.env.MIGRATE_DATABASE_URL;
if (!url) {
  console.error(
    "MIGRATE_DATABASE_URL is not set. In Vercel → Settings → Environment Variables, add Neon's " +
      "direct connection string (see docs/deploy-free.md).",
  );
  process.exit(1);
}

console.log("Applying database migrations to the live database…");
const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, DATABASE_URL: url },
});
process.exit(result.status ?? 1);
