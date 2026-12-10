import { NextResponse } from "next/server";
import { DEMO_MODE } from "@/config/demo";
import { getDb, hasDatabase } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type DatabaseState = "ok" | "down" | "not_configured";

async function checkDatabase(): Promise<DatabaseState> {
  if (!hasDatabase()) return "not_configured";
  try {
    await getDb().$queryRaw`SELECT 1`;
    return "ok";
  } catch (error) {
    console.error("Health check: database unreachable:", error instanceof Error ? error.name : "unknown");
    return "down";
  }
}

/**
 * For uptime checks and the Docker setup. Healthy means: the demo is on, or the database answers.
 * Says nothing about the server beyond that.
 */
export async function GET() {
  const database = await checkDatabase();
  const healthy = database === "ok" || (DEMO_MODE && database === "not_configured");
  return NextResponse.json(
    { status: healthy ? "ok" : "error", demoMode: DEMO_MODE, database, version: process.env.APP_VERSION ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
