import { NextResponse, type NextRequest } from "next/server";
import { LIVE_DASHBOARD_PATHS } from "@/config/account";
import { DEMO_MODE } from "@/config/demo";

/**
 * Real mode only: dashboard screens that still run on demo data are closed.
 * This is a routing rule, not the security check. Every live page checks the
 * session on the server itself (src/server/session.ts).
 */
export function middleware(request: NextRequest) {
  if (DEMO_MODE) return NextResponse.next();
  const path = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  if (LIVE_DASHBOARD_PATHS.has(path)) return NextResponse.next();
  return NextResponse.redirect(new URL("/dashboard", request.url));
}

export const config = { matcher: ["/dashboard/:path+"] };
