import type { NavItem } from "./navigation";
import { hasRole } from "./roles";

/**
 * Dashboard screens that work in real mode. Every other /dashboard page is demo
 * only, and src/middleware.ts sends real-mode visitors back to the overview.
 * Add a screen here when it gets a real backend. Each page still checks the
 * person's role on the server; the menu only hides what they cannot use.
 */
const overview: NavItem = { label: "Overview", href: "/dashboard", icon: "LayoutDashboard" };
const settings: NavItem = { label: "Account & security", href: "/dashboard/settings", icon: "ShieldCheck" };
const staffAccounts: NavItem = { label: "Staff accounts", href: "/dashboard/staff", icon: "IdCard" };

const ALL_LIVE: NavItem[] = [overview, staffAccounts, settings];

export const LIVE_DASHBOARD_PATHS = new Set(ALL_LIVE.map((item) => item.href));

export function accountNavFor(roles: readonly string[]): NavItem[] {
  return [overview, ...(hasRole(roles, "admin") ? [staffAccounts] : []), settings];
}
