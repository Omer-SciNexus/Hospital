"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LoaderCircle, LogOut, ShieldAlert, Siren, UserPlus, Users } from "lucide-react";
import { ACCESS_BASIS_LABELS, BREAK_GLASS_HOURS, BREAK_GLASS_REASONS, type AccessBasis, type BreakGlassReason } from "@/config/access";
import { roleLabels, type AccountRole } from "@/config/roles";
import { formatDateTime, formatDay } from "@/lib/utils";
import { joinMyCareTeam, leaveMyCareTeam, openEmergencyAccess } from "@/server/patients/access-actions";
import { FormError } from "@/components/auth/account/shared";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label, NativeSelect, Textarea } from "@/components/ui/form-controls";
import type { ContactDetailsValues } from "@/lib/contact-details";
import { ContactPanel } from "./contact-panel";
import { useAction } from "./use-action";

export interface RecordPatient {
  id: string;
  mrn: string;
  name: string;
  birthDate: string;
}

function BackLink() {
  return (
    <Button asChild variant="link" size="sm" className="mb-4">
      <Link href="/dashboard/patients">
        <ArrowLeft aria-hidden /> Back to patients
      </Link>
    </Button>
  );
}

/* ------------------------------------------------------------------ record */

export function ClinicalRecord({
  patient,
  basis,
  emergencyUntil,
  departments,
  careTeam,
  contact,
  linked,
  allergies,
  stay,
  vitals,
  notes,
  lab,
  medicines,
  messages,
}: {
  patient: RecordPatient;
  basis: AccessBasis;
  emergencyUntil: string | null;
  departments: { name: string; since: string }[];
  careTeam: { name: string; role: string; since: string; isMe: boolean }[];
  contact: ContactDetailsValues | null;
  linked: boolean;
  /** The allergies and alerts panel (src/components/allergies/allergy-forms.tsx). */
  allergies: React.ReactNode;
  /** The hospital stay panel (src/components/stays/stay-panel.tsx). */
  stay: React.ReactNode;
  /** The vital signs panel (src/components/vitals/vitals-forms.tsx). */
  vitals: React.ReactNode;
  /** The visit notes panel (src/components/notes/staff-notes.tsx). */
  notes: React.ReactNode;
  /** The lab tests panel (src/components/lab/staff-lab.tsx). */
  lab: React.ReactNode;
  /** The medicines panel (src/components/prescriptions/prescription-forms.tsx). */
  medicines: React.ReactNode;
  /** The messages panel (src/components/messages/record-messages.tsx). */
  messages: React.ReactNode;
}) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  const inTeam = basis === "care_team";

  return (
    <div>
      <BackLink />
      {basis === "emergency" && emergencyUntil && (
        <p role="status" className="mb-6 flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          <Siren className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span suppressHydrationWarning>
            Emergency access until {formatDateTime(emergencyUntil)}. Everything you open is logged, and an admin will check the reason you gave.
          </span>
        </p>
      )}
      <PageHeader
        eyebrow="Patient record"
        title={patient.name}
        description={`Born ${formatDay(patient.birthDate)} · Hospital number ${patient.mrn}`}
        actions={<Badge variant={basis === "emergency" ? "red" : "green"}>{ACCESS_BASIS_LABELS[basis]}</Badge>}
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          {allergies}
          {vitals}
          {notes}
          {medicines}
          {lab}
        </div>
        <div className="space-y-6">
          {stay}
          <Panel title="Under the care of">
            {departments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No department right now.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {departments.map((d) => (
                  <li key={d.name} className="flex justify-between gap-3">
                    <span className="font-semibold">{d.name}</span>
                    <span className="text-muted-foreground">since {formatDay(d.since)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Care team">
            {careTeam.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody yet.</p>
            ) : (
              <ul className="space-y-2 text-sm" aria-label="Care team">
                {careTeam.map((m) => (
                  <li key={`${m.name}-${m.since}`} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <Users className="size-4 text-muted-foreground" aria-hidden />
                      <span className="font-semibold">{m.name}</span>
                      {m.isMe && <Badge variant="muted">You</Badge>}
                    </span>
                    <span className="text-muted-foreground">{roleLabels[m.role as AccountRole] ?? m.role}</span>
                  </li>
                ))}
              </ul>
            )}
            <FormError message={error} />
            {inTeam ? (
              <Button variant="outline" size="sm" className="mt-4" disabled={pending} onClick={() => run(() => leaveMyCareTeam(patient.id), "You left the care team", () => router.refresh())}>
                {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <LogOut aria-hidden />}
                Leave the care team
              </Button>
            ) : basis === "department" ? (
              <Button variant="soft" size="sm" className="mt-4" disabled={pending} onClick={() => run(() => joinMyCareTeam(patient.id), "You joined the care team", () => router.refresh())}>
                {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
                Join the care team
              </Button>
            ) : null}
            {!inTeam && basis === "department" && (
              <p className="mt-2 text-xs text-muted-foreground">Join when you treat this patient. You keep access after the department&apos;s care ends, until you leave.</p>
            )}
          </Panel>
          {messages}
          <ContactPanel contact={contact} linked={linked} />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ break the glass */

export function BreakGlass({ patient }: { patient: RecordPatient }) {
  const router = useRouter();
  const [category, setCategory] = useState("");
  const [reason, setReason] = useState("");
  const [understood, setUnderstood] = useState(false);
  const { pending, error, run } = useAction();

  return (
    <div>
      <BackLink />
      <PageHeader eyebrow="Patient record" title={patient.name} description={`Born ${formatDay(patient.birthDate)} · Hospital number ${patient.mrn}`} />
      <Panel title="You do not have access to this record" className="max-w-2xl">
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-coral-700" aria-hidden />
          This patient is not in your care team, and none of your departments is caring for them. If you need the record to treat the patient, give the
          reason below. Access lasts {BREAK_GLASS_HOURS} hours. Your name, the reason and every page you open are logged, and an admin checks each case.
        </p>
        <form
          noValidate
          className="mt-6 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => openEmergencyAccess({ patientId: patient.id, category: category as BreakGlassReason, reason, understood: understood as true }),
              "Emergency access opened",
              () => router.refresh(),
            );
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="bg-category">Reason</Label>
            <NativeSelect id="bg-category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Choose…</option>
              {Object.entries(BREAK_GLASS_REASONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-2">
            <Label htmlFor="bg-reason">Explain in a few words</Label>
            <Textarea id="bg-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className="min-h-24" />
            <p className="text-xs text-muted-foreground">For example: “Patient brought to the emergency room, unconscious.” No other medical details.</p>
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
            I understand that this access is logged and checked, and that misuse is a disciplinary matter.
          </label>
          <FormError message={error} />
          <Button type="submit" variant="danger" disabled={pending}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Siren aria-hidden />}
            Open the record
          </Button>
        </form>
      </Panel>
    </div>
  );
}
