/**
 * Invites a staff member from the command line. Use it for the first admin, when
 * nobody can sign in yet to invite them from the Staff accounts screen.
 *
 *   npm run staff:invite -- --email anna@hospital.eu --roles admin
 *   npm run staff:invite -- --email ben@hospital.eu --roles doctor,admin --departments cardiology
 *
 * Prints the invite link and also emails it. Needs the real-mode settings in .env.
 */
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

async function main() {
  const email = arg("email");
  const roles = list(arg("roles"));
  if (!email || roles.length === 0) {
    console.error("Usage: npm run staff:invite -- --email <email> --roles admin[,doctor,...] [--departments cardiology,...]");
    process.exit(1);
  }
  // Imported after dotenv so the settings check sees .env.
  const { createStaffInvite } = await import("../src/server/staff/invites");
  const { getDb } = await import("../src/server/db");
  const { url } = await createStaffInvite({ email, roles: roles as never, departments: list(arg("departments")) }, null);
  console.log(`Invite created for ${email}. It was emailed, and here is the link:\n\n${url}\n`);
  await getDb().$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
