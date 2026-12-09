import { config } from "dotenv";

// Same files the app reads. Real environment variables (CI) win over both.
config({ path: [".env.local", ".env"], quiet: true });

/** The app under test. Must be the same address as NEXT_PUBLIC_SITE_URL, or sign-in refuses the requests. */
export const BASE_URL = process.env.E2E_BASE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3131";

/** Mailpit, the local test inbox. */
export const MAIL_URL = process.env.E2E_MAIL_URL ?? "http://127.0.0.1:8025";

export const DATABASE_URL = process.env.DATABASE_URL ?? "";

/** The app's secret, to work out the keyed hashes it stores (never the values themselves). */
export const AUTH_SECRET = process.env.BETTER_AUTH_SECRET ?? "";
