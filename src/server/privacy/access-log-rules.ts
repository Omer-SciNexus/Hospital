import { BREAK_GLASS_REASONS, type BreakGlassReason } from "@/config/access";
import { departmentsBySlug } from "@/config/departments";
import { ACCESS_LOG_GROUP_MINUTES } from "@/config/profile";
import { roleLabels, type AccountRole } from "@/config/roles";

/** One audit row about a patient record, as read from the database. */
export interface AccessEvent {
  at: Date;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  details: unknown;
}

/** One line in "Who opened my record". Never names the staff member. */
export interface AccessLogRow {
  /** Newest view in the group. */
  at: string;
  /** Oldest view in the group (same as `at` for one view). */
  from: string;
  views: number;
  /** For example "Nurse, Cardiology" or "Reception". */
  who: string;
  /** Why they could open it, in the patient's words. */
  reason: string;
  emergency: boolean;
}

/** The audit actions that count as someone looking at a patient's record. */
export const ACCESS_LOG_ACTIONS = ["patient.record_viewed", "patient.emergency_access"] as const;

const REASONS: Record<string, string> = {
  care_team: "Member of your care team",
  department: "Your care in their department",
  emergency: "Emergency access",
  reception: "Reception desk",
  lab_order: "A lab test ordered for you",
  prescription: "A medicine prescribed for you (pharmacy)",
  handover: "Nurse handover on your ward",
};

function detailsOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function whoOf(role: string | null, departments: unknown) {
  const roleName = role ? (roleLabels[role as AccountRole] ?? "Staff") : "Staff";
  const names = typeof departments === "string" && departments ? departments.split(",").map((slug) => departmentsBySlug[slug]?.name ?? slug) : [];
  return names.length ? `${roleName}, ${names.join(", ")}` : roleName;
}

function describe(event: AccessEvent): { key: string; who: string; reason: string; emergency: boolean } {
  const d = detailsOf(event.details);
  const who = whoOf(event.actorRole, d.departments);
  if (event.action === "patient.emergency_access") {
    const category = BREAK_GLASS_REASONS[d.category as BreakGlassReason] ?? "Other reason";
    return { key: `${event.actorId}|start|${d.accessId}`, who, reason: `Emergency access started (${category})`, emergency: true };
  }
  const basis = d.screen === "reception" ? "reception" : typeof d.basis === "string" ? d.basis : "unknown";
  return { key: `${event.actorId}|view|${basis}`, who, reason: REASONS[basis] ?? "Record opened", emergency: basis === "emergency" };
}

/**
 * Turns audit rows (newest first) into the lines a patient sees. Views by the same
 * staff member for the same reason, less than an hour apart, become one line.
 */
export function buildAccessLog(eventsNewestFirst: AccessEvent[], groupMinutes = ACCESS_LOG_GROUP_MINUTES): AccessLogRow[] {
  const windowMs = groupMinutes * 60 * 1000;
  const rows: AccessLogRow[] = [];
  const open = new Map<string, AccessLogRow>();
  for (const event of eventsNewestFirst) {
    const { key, who, reason, emergency } = describe(event);
    const current = open.get(key);
    if (current && new Date(current.from).getTime() - event.at.getTime() <= windowMs) {
      current.from = event.at.toISOString();
      current.views += 1;
      continue;
    }
    const row = { at: event.at.toISOString(), from: event.at.toISOString(), views: 1, who, reason, emergency };
    open.set(key, row);
    rows.push(row);
  }
  return rows;
}
