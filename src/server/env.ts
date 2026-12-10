import "server-only";
import { z } from "zod";
import { DEMO_MODE } from "@/config/demo";

/** An empty value counts as "not set". */
const optional = <T extends z.ZodType>(type: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), type.optional());

const schema = z.object({
  DATABASE_URL: optional(z.string().trim().regex(/^postgres(ql)?:\/\//, "must start with postgresql://")),
  /** Signs session cookies. Make one with: openssl rand -base64 32 */
  BETTER_AUTH_SECRET: optional(z.string().min(32, "must be at least 32 characters")),
  /** Public address of the app, used in email links. */
  NEXT_PUBLIC_SITE_URL: optional(z.url({ protocol: /^https?$/, message: "must be a full http(s) address" })),
  SMTP_HOST: optional(z.string().trim()),
  SMTP_PORT: optional(z.coerce.number().int().min(1).max(65535)),
  SMTP_USER: optional(z.string()),
  SMTP_PASSWORD: optional(z.string()),
  /** "true" for port 465 (TLS from the start). Other ports upgrade with STARTTLS. */
  SMTP_SECURE: optional(z.enum(["true", "false"])),
  MAIL_FROM: optional(z.string().trim()),
  /**
   * The request header that holds the visitor's IP address, set by the host's proxy.
   * Behind Cloudflare: cf-connecting-ip. Unset: x-forwarded-for with one address (Vercel sets it).
   */
  CLIENT_IP_HEADER: optional(z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/, "must be a header name")),
  /** Secret for the scheduled clean-up call (POST /api/cron/housekeeping). At least 32 characters. */
  CRON_SECRET: optional(z.string().min(32, "must be at least 32 characters")),
});

export type ServerEnv = z.infer<typeof schema>;

/** Needed in real mode, where people sign in for real. */
const REQUIRED_IN_REAL_MODE = ["DATABASE_URL", "BETTER_AUTH_SECRET", "NEXT_PUBLIC_SITE_URL", "SMTP_HOST", "MAIL_FROM"] as const;

/**
 * Checks server settings. In real mode a missing setting stops the server at
 * start (see src/instrumentation.ts) instead of failing on a patient's request.
 * Error messages name the setting but never repeat its value.
 */
export function parseServerEnv(source: Record<string, string | undefined>, demoMode: boolean): ServerEnv {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server settings: ${problems}. See .env.example.`);
  }
  if (!demoMode) {
    const missing = REQUIRED_IN_REAL_MODE.filter((key) => !result.data[key]);
    if (missing.length) {
      throw new Error(`${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} required when NEXT_PUBLIC_DEMO_MODE=false. See .env.example.`);
    }
  }
  return result.data;
}

export const serverEnv = parseServerEnv(
  {
    ...process.env,
    // Written out so Next.js puts in the value from build time, the same one the browser
    // code uses. A Docker container gets it as a build argument, not as a runtime setting.
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  },
  DEMO_MODE,
);
