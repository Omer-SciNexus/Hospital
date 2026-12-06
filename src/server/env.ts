import "server-only";
import { z } from "zod";
import { DEMO_MODE } from "@/config/demo";

const schema = z.object({
  // An empty value counts as "not set".
  DATABASE_URL: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^postgres(ql)?:\/\//, "must start with postgresql://")
      .optional(),
  ),
});

export type ServerEnv = z.infer<typeof schema>;

/**
 * Checks server settings. In real mode (demo switch off) a database is required,
 * so a missing URL stops the app at start instead of failing on the first page.
 */
export function parseServerEnv(source: Record<string, string | undefined>, demoMode: boolean): ServerEnv {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server settings: ${problems}. See .env.example.`);
  }
  if (!demoMode && !result.data.DATABASE_URL) {
    throw new Error("DATABASE_URL is required when NEXT_PUBLIC_DEMO_MODE=false. See .env.example.");
  }
  return result.data;
}

export const serverEnv = parseServerEnv(process.env, DEMO_MODE);
