import { BedDouble } from "lucide-react";
import type { PatientStay } from "@/server/stays/stays";
import { Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";

/**
 * Hospital stays as patients and family members see them: the department, the wards and the
 * dates, and whether the discharge letter is ready. Never the bed or the nurses' notes.
 */
export function PatientStays({ stays, letterWhere }: { stays: PatientStay[]; letterWhere: string }) {
  if (stays.length === 0) return null;
  return (
    <Panel title="Hospital stays">
      <ul className="space-y-4" aria-label="Hospital stays">
        {stays.map((s) => (
          <li key={s.id} aria-label={`Hospital stay from ${s.admitted}`} className="flex items-start gap-3 text-sm">
            <BedDouble className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                {s.department}
                {s.current && <Badge variant="blue">In hospital now</Badge>}
              </p>
              <p className="text-muted-foreground">{s.discharged ? `${s.admitted} to ${s.discharged}` : `Since ${s.admitted}`}</p>
              <p className="text-muted-foreground">
                {s.wards.length === 1 ? `Ward: ${s.wards[0].name}` : `Wards: ${s.wards.map((w) => `${w.name} (from ${w.since})`).join(", ")}`}
              </p>
              {s.destination && <p className="text-muted-foreground">Went to: {s.destination}</p>}
              {!s.current && (
                <p className="mt-1">{s.letterSigned ? `The discharge letter is ready: ${letterWhere}.` : "The discharge letter is not ready yet."}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
