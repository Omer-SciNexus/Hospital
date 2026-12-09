import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { DEMO_MODE } from "@/config/demo";
import { serverEnv } from "@/server/env";
import { runHousekeeping } from "@/server/privacy/housekeeping";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Compares in constant time, so the answer time does not give the secret away. */
function rightSecret(header: string | null) {
  const secret = serverEnv.CRON_SECRET;
  if (!secret || !header?.startsWith("Bearer ")) return false;
  return timingSafeEqual(digest(header.slice("Bearer ".length)), digest(secret));
}

/**
 * Runs the clean-up once: account deletions that are due, expired sessions and links,
 * visit reminders. For hosts where the app sleeps (free plans), a scheduler calls this
 * with "Authorization: Bearer <CRON_SECRET>" (see .github/workflows/housekeeping.yml).
 * Answers with counts only, never personal data. Without CRON_SECRET the address does not exist.
 */
export async function POST(request: Request) {
  if (DEMO_MODE || !serverEnv.CRON_SECRET) return new NextResponse(null, { status: 404 });
  if (!rightSecret(request.headers.get("authorization"))) return new NextResponse(null, { status: 401 });
  try {
    const result = await runHousekeeping();
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Scheduled housekeeping failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ ok: false }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
