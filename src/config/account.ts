import type { NavItem } from "./navigation";
import { clinicalRoleOf } from "./access";
import { hasRole } from "./roles";

/**
 * Dashboard screens that work in real mode. Every other /dashboard page is demo
 * only, and src/middleware.ts sends real-mode visitors back to the overview.
 * Add a screen here when it gets a real backend. Each page still checks the
 * person's role on the server; the menu only hides what they cannot use.
 */
const overview: NavItem = { label: "Overview", href: "/dashboard", icon: "LayoutDashboard" };
const myRecord: NavItem = { label: "My hospital record", href: "/dashboard/link-record", icon: "FileHeart" };
const messages: NavItem = { label: "Messages", href: "/dashboard/messages", icon: "MessageCircle" };
const family: NavItem = { label: "Family access", href: "/dashboard/family", icon: "HeartHandshake" };
const myNotes: NavItem = { label: "My visit notes", href: "/dashboard/records", icon: "NotebookPen" };
const myResults: NavItem = { label: "My lab results", href: "/dashboard/results", icon: "FlaskConical" };
const myVitals: NavItem = { label: "My vital signs", href: "/dashboard/vitals", icon: "Activity" };
const labResults: NavItem = { label: "Lab results", href: "/dashboard/results", icon: "FlaskConical" };
const labQueue: NavItem = { label: "Lab queue", href: "/dashboard/lab-queue", icon: "FlaskConical" };
const myMedicines: NavItem = { label: "My medicines", href: "/dashboard/prescriptions", icon: "Pill" };
const prescriptions: NavItem = { label: "Prescriptions", href: "/dashboard/prescriptions", icon: "Pill" };
const pharmacyQueue: NavItem = { label: "Pharmacy queue", href: "/dashboard/rx-queue", icon: "Pill" };
const profile: NavItem = { label: "My profile", href: "/dashboard/profile", icon: "CircleUser" };
const privacy: NavItem = { label: "Privacy & my data", href: "/dashboard/privacy", icon: "LockKeyhole" };
const reception: NavItem = { label: "Reception", href: "/dashboard/reception", icon: "ClipboardList" };
const patients: NavItem = { label: "Patients", href: "/dashboard/patients", icon: "Users" };
const accessReview: NavItem = { label: "Access review", href: "/dashboard/access-review", icon: "FileSearch" };
const staffAccounts: NavItem = { label: "Staff accounts", href: "/dashboard/staff", icon: "IdCard" };
const appointments: NavItem = { label: "My appointments", href: "/dashboard/appointments", icon: "CalendarDays" };
const schedule: NavItem = { label: "My schedule", href: "/dashboard/schedule", icon: "CalendarClock" };
const doctorProfile: NavItem = { label: "My public profile", href: "/dashboard/doctor-profile", icon: "Stethoscope" };
const visits: NavItem = { label: "Visits", href: "/dashboard/visits", icon: "CalendarCheck" };
const doctorsAdmin: NavItem = { label: "Doctors", href: "/dashboard/doctors", icon: "Stethoscope" };
const settings: NavItem = { label: "Account & security", href: "/dashboard/settings", icon: "ShieldCheck" };
const wardBoard: NavItem = { label: "Ward board", href: "/dashboard/ward", icon: "BedDouble" };
const whoIsWhere: NavItem = { label: "Who is where", href: "/dashboard/ward", icon: "BedDouble" };
const handover: NavItem = { label: "Handover", href: "/dashboard/handover", icon: "ClipboardList" };
const wardsAdmin: NavItem = { label: "Wards and beds", href: "/dashboard/wards", icon: "Building2" };

const ALL_LIVE: NavItem[] = [overview, appointments, messages, myNotes, myResults, myVitals, labQueue, myMedicines, pharmacyQueue, family, myRecord, profile, schedule, doctorProfile, patients, wardBoard, handover, visits, reception, staffAccounts, doctorsAdmin, wardsAdmin, accessReview, settings, privacy];

/** Live screens that have pages below them, for example /dashboard/reception/<record>. */
const LIVE_SECTIONS = [reception.href, patients.href, doctorsAdmin.href, messages.href, family.href, labQueue.href, pharmacyQueue.href];

const LIVE_DASHBOARD_PATHS = new Set(ALL_LIVE.map((item) => item.href));

/** True when a dashboard path (without a trailing slash) works in real mode. */
export function isLiveDashboardPath(path: string) {
  return LIVE_DASHBOARD_PATHS.has(path) || LIVE_SECTIONS.some((section) => path.startsWith(`${section}/`));
}

export function accountNavFor(roles: readonly string[]): NavItem[] {
  return [
    overview,
    ...(hasRole(roles, "patient") && !clinicalRoleOf(roles) ? [appointments, messages, myNotes, myResults, myVitals, myMedicines, family, myRecord, profile] : []),
    // Staff who are also patients use messages, lab results and medicines as staff (see those pages).
    ...(hasRole(roles, "patient") && clinicalRoleOf(roles) ? [appointments, myNotes, family, myRecord, profile] : []),
    ...(hasRole(roles, "doctor") ? [schedule, doctorProfile] : []),
    ...(clinicalRoleOf(roles) ? [patients, wardBoard, labResults, prescriptions, messages] : []),
    ...(hasRole(roles, "nurse") ? [handover] : []),
    ...(hasRole(roles, "lab") ? [labQueue] : []),
    ...(hasRole(roles, "pharmacist") ? [pharmacyQueue] : []),
    ...(hasRole(roles, "reception") ? [visits, reception, ...(clinicalRoleOf(roles) ? [] : [whoIsWhere])] : []),
    ...(hasRole(roles, "admin") ? [staffAccounts, doctorsAdmin, wardsAdmin, accessReview] : []),
    settings,
    privacy,
  ];
}
