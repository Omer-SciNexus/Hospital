import type { NavItem } from "./navigation";

/**
 * Dashboard screens that work in real mode. Every other /dashboard page is demo
 * only, and src/middleware.ts sends real-mode visitors back to the overview.
 * Add a screen here when it gets a real backend.
 */
export const accountNav: NavItem[] = [
  { label: "Overview", href: "/dashboard", icon: "LayoutDashboard" },
  { label: "Account & security", href: "/dashboard/settings", icon: "ShieldCheck" },
];

export const LIVE_DASHBOARD_PATHS = new Set(accountNav.map((item) => item.href));

/** Names shown for the roles stored on an account. */
export const roleLabels: Record<string, string> = {
  patient: "Patient",
  doctor: "Doctor",
  nurse: "Nurse",
  admin: "Admin",
  pharmacist: "Pharmacist / Lab",
  billing: "Billing / Insurance",
  reception: "Reception",
};
