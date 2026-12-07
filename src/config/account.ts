import type { NavItem } from "./navigation";
import { hasRole } from "./roles";

/**
 * Dashboard screens that work in real mode. Every other /dashboard page is demo
 * only, and src/middleware.ts sends real-mode visitors back to the overview.
 * Add a screen here when it gets a real backend. Each page still checks the
 * person's role on the server; the menu only hides what they cannot use.
 */
const overview: NavItem = { label: "Overview", href: "/dashboard", icon: "LayoutDashboard" };
const myRecord: NavItem = { label: "My hospital record", href: "/dashboard/link-record", icon: "FileHeart" };
const reception: NavItem = { label: "Reception", href: "/dashboard/reception", icon: "ClipboardList" };
const staffAccounts: NavItem = { label: "Staff accounts", href: "/dashboard/staff", icon: "IdCard" };
const settings: NavItem = { label: "Account & security", href: "/dashboard/settings", icon: "ShieldCheck" };

const ALL_LIVE: NavItem[] = [overview, myRecord, reception, staffAccounts, settings];

/** Live screens that have pages below them, for example /dashboard/reception/<record>. */
const LIVE_SECTIONS = [reception.href];

const LIVE_DASHBOARD_PATHS = new Set(ALL_LIVE.map((item) => item.href));

/** True when a dashboard path (without a trailing slash) works in real mode. */
export function isLiveDashboardPath(path: string) {
  return LIVE_DASHBOARD_PATHS.has(path) || LIVE_SECTIONS.some((section) => path.startsWith(`${section}/`));
}

export function accountNavFor(roles: readonly string[]): NavItem[] {
  return [
    overview,
    ...(hasRole(roles, "patient") ? [myRecord] : []),
    ...(hasRole(roles, "reception") ? [reception] : []),
    ...(hasRole(roles, "admin") ? [staffAccounts] : []),
    settings,
  ];
}
