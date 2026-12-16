"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Siren } from "lucide-react";
import { ACCESS_BASIS_LABELS, BREAK_GLASS_HOURS } from "@/config/access";
import { formatDateTime, formatDay } from "@/lib/utils";
import { findPatientsClinical, type ClinicalSearchRow } from "@/server/patients/access-actions";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { PatientSearchForm } from "./patient-search";

export interface ListPatient {
  id: string;
  mrn: string;
  name: string;
  birthDate: string;
  /** Short label, for example the department name. */
  note: string;
  /** For emergency access: when it ends (shown in the viewer's time zone). */
  until?: string;
}

/** Doctors and nurses: allergies patients reported, their care-team patients, their departments' patients, and search. */
export function MyPatients({
  careTeam,
  department,
  emergency,
  allergiesToCheck = [],
  scoresToReview = [],
}: {
  careTeam: ListPatient[];
  department: ListPatient[];
  emergency: ListPatient[];
  /** One row per allergy a patient reported, waiting for a doctor or nurse. */
  allergiesToCheck?: ListPatient[];
  /** One row per patient whose NEWS2 warning score waits for a doctor. */
  scoresToReview?: ListPatient[];
}) {
  const [rows, setRows] = useState<ClinicalSearchRow[] | null>(null);
  return (
    <div>
      <PageHeader
        eyebrow="Clinical"
        title="Patients"
        description="You can open the records of patients in your care team and of patients your departments are caring for. Every opened record is logged."
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-6">
          {emergency.length > 0 && <PatientList title="Emergency access (open now)" rows={emergency} variant="red" />}
          {scoresToReview.length > 0 && <PatientList title="Warning scores to review (NEWS2)" rows={scoresToReview} variant="red" />}
          {allergiesToCheck.length > 0 && <PatientList title="Allergies reported by patients, to check" rows={allergiesToCheck} />}
          <PatientList title="My care team" rows={careTeam} empty="You are not in any care team yet. Open a patient of your department and choose “Join the care team”." />
          <PatientList title="My departments" rows={department} empty="No patients are under the care of your departments right now." />
        </div>
        <div className="space-y-6">
          <Panel title="Find another patient" className="h-fit">
            <PatientSearchForm search={findPatientsClinical} onResults={setRows} />
          </Panel>
          {rows && <SearchResults rows={rows} />}
        </div>
      </div>
    </div>
  );
}

function PatientList({ title, rows, empty, variant }: { title: string; rows: ListPatient[]; empty?: string; variant?: "red" }) {
  return (
    <Panel title={`${title} (${rows.length})`} bodyClassName="p-0">
      {rows.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border" aria-label={title}>
          {rows.map((r) => (
            <li key={`${r.id}-${r.note}`}>
              <Link href={`/dashboard/patients/${r.id}`} className="flex items-center gap-3 p-5 hover:bg-muted">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{r.name}</p>
                  <p className="text-sm text-muted-foreground">
                    Born {formatDay(r.birthDate)} · <span className="font-mono">{r.mrn}</span>
                  </p>
                </div>
                <Badge variant={variant === "red" ? "red" : "outline"} suppressHydrationWarning>
                  {r.until ? `Until ${formatDateTime(r.until)}` : r.note}
                </Badge>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function SearchResults({ rows }: { rows: ClinicalSearchRow[] }) {
  return (
    <Panel title={rows.length === 1 ? "1 record found" : `${rows.length} records found`} bodyClassName="p-0">
      {rows.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">No record matches.</p>
      ) : (
        <ul className="divide-y divide-border" aria-label="Search results">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/dashboard/patients/${r.id}`} className="flex items-center gap-3 p-5 hover:bg-muted">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{r.name}</p>
                  <p className="text-sm text-muted-foreground">
                    Born {formatDay(r.birthDate)} · <span className="font-mono">{r.mrn}</span>
                  </p>
                </div>
                {r.access ? (
                  <Badge variant={r.access === "emergency" ? "red" : "green"}>{ACCESS_BASIS_LABELS[r.access]}</Badge>
                ) : (
                  <Badge variant="coral">
                    <Siren aria-hidden /> Needs a reason
                  </Badge>
                )}
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-border p-5 text-xs text-muted-foreground">
        To open a patient outside your care team and departments, you must give a reason. Access lasts {BREAK_GLASS_HOURS} hours and an admin checks every
        one.
      </p>
    </Panel>
  );
}
