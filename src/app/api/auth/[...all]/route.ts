import { toNextJsHandler } from "better-auth/next-js";
import { DEMO_MODE } from "@/config/demo";
import { getAuth } from "@/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** All sign-in, sign-up and password endpoints (Better Auth). Closed in demo mode. */
async function handle(request: Request) {
  if (DEMO_MODE) return new Response("Not found", { status: 404 });
  const handlers = toNextJsHandler(getAuth());
  return request.method === "GET" ? handlers.GET(request) : handlers.POST(request);
}

export { handle as GET, handle as POST };
