"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, BedDouble, Siren } from "lucide-react";
import type { NewsBand } from "@/config/vitals";
import type { BoardPatient, WardBoard } from "@/server/stays/wards";
import type { WardChoice } from "@/server/stays/stays";
import { moveToBed } from "@/server/stays/actions";
import { FormError } from "@/components/auth/account/shared";
import { useAction } from "@/components/patients/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label, NativeSelect } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";

const BAND_STYLE: Record<NewsBand, string> = {
  low: "border-border",
  low_medium: "border-amber-400 dark:border-amber-600",
  medium: "border-orange-500 dark:border-orange-500",
  high: "border-red-600 dark:border-red-500",
};

/** The ward board: every bed, who is in it, who waits for a bed. Doctors and nurses give and change beds here. */
export function WardBoardView({ board, choices, role }: { board: WardBoard; choices: WardChoice[]; role: "doctor" | "nurse" }) {
  const occupied = board.beds.filter((b) => b.patient).length;
  const open = board.beds.filter((b) => b.status === "open").length;
  const closed = board.beds.length - open;
  // Nurses move patients within the department; doctors anywhere.
  const allowed = role === "doctor" ? choices : choices.filter((w) => w.department === board.department);

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Beds">
        <Stat label="Patients in a bed" value={`${occupied}/${open}`} />
        <Stat label="Free beds" value={open - occupied} />
        <Stat label="Closed beds" value={closed} />
        <Stat label="Waiting for a bed" value={board.waiting.length} tone={board.waiting.length ? "warn" : undefined} />
      </dl>

      {board.waiting.length > 0 && (
        <section aria-label="Waiting for a bed" className="rounded-2xl border border-amber-300 bg-amber-50/60 p-4 dark:border-amber-800 dark:bg-amber-950/40">
          <h2 className="font-bold">Waiting for a bed</h2>
          <ul className="mt-3 grid gap-3 lg:grid-cols-2">
            {board.waiting.map((p) => (
              <li key={p.stayId} className="rounded-xl border border-border bg-surface p-3">
                <PatientLine patient={p} />
                <MoveControl patient={p} wards={allowed} label="Give a bed" />
              </li>
            ))}
          </ul>
        </section>
      )}

      <ul className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" aria-label="Beds in this ward">
        {board.beds.map((bed) => (
          <li
            key={bed.id}
            aria-label={`Bed ${bed.label}`}
            className={cn(
              "flex flex-col rounded-2xl border-2 bg-surface p-4",
              bed.patient ? BAND_STYLE[bed.patient.news2?.band ?? "low"] : "border-dashed border-border",
              bed.status === "closed" && "bg-muted/50",
            )}
          >
            <p className="flex items-center justify-between gap-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
              <span className="flex items-center gap-1.5">
                <BedDouble className="size-4" aria-hidden /> Bed {bed.label}
              </span>
              {bed.status === "closed" ? <Badge variant="muted">Closed: {bed.reason}</Badge> : !bed.patient && <Badge variant="green">Free</Badge>}
            </p>
            {bed.patient && (
              <div className="mt-2 flex flex-1 flex-col">
                <PatientLine patient={bed.patient} />
                <MoveControl patient={bed.patient} wards={allowed} label="Move" />
              </div>
            )}
          </li>
        ))}
      </ul>
      {board.beds.length === 0 && <p className="text-sm text-muted-foreground">This ward has no beds yet. An admin adds them.</p>}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "warn" }) {
  return (
    <div className={cn("rounded-2xl border border-border bg-surface px-4 py-3", tone === "warn" && "border-amber-400")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-bold">{value}</dd>
    </div>
  );
}

function PatientLine({ patient }: { patient: BoardPatient }) {
  return (
    <div>
      <Link href={`/dashboard/patients/${patient.patientId}`} className="font-bold text-primary underline-offset-4 hover:underline">
        {patient.name}
      </Link>
      <p className="text-xs text-muted-foreground">
        {patient.age} years · {patient.mrn} · since {patient.since}
      </p>
      <p className="mt-1.5 flex flex-wrap gap-1.5">
        {patient.news2 ? (
          <Badge variant={patient.news2.band === "low" ? "muted" : patient.news2.band === "low_medium" ? "coral" : "red"}>
            NEWS2 {patient.news2.score} · {patient.news2.label}
          </Badge>
        ) : (
          <Badge variant="outline">No NEWS2 yet</Badge>
        )}
        {patient.needsReview && (
          <Badge variant="red">
            <Siren className="mr-1 inline size-3" aria-hidden />
            Needs review
          </Badge>
        )}
      </p>
    </div>
  );
}

/** One select for "where to": every free bed in the wards this person may use. */
function MoveControl({ patient, wards, label }: { patient: BoardPatient; wards: WardChoice[]; label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const { pending, error, run } = useAction();
  const id = `move-${patient.stayId}`;
  if (!open) {
    return (
      <Button size="sm" variant="soft" className="mt-3 self-start" onClick={() => setOpen(true)}>
        <ArrowRightLeft aria-hidden /> {label}
      </Button>
    );
  }
  return (
    <form
      noValidate
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const [wardId, bedId] = target.split("|");
        run(() => moveToBed({ stayId: patient.stayId, wardId: wardId ?? "", bedId: bedId ?? "" }), "Bed changed", () => {
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <Label htmlFor={id}>{label === "Move" ? `Move ${patient.name} to` : `Bed for ${patient.name}`}</Label>
      <NativeSelect id={id} value={target} onChange={(e) => setTarget(e.target.value)}>
        <option value="">Choose a free bed…</option>
        {wards.map((w) => (
          <optgroup key={w.id} label={`${w.name} (${w.departmentName})`}>
            {w.freeBeds.map((b) => (
              <option key={b.id} value={`${w.id}|${b.id}`}>
                {w.name} · bed {b.label}
              </option>
            ))}
          </optgroup>
        ))}
      </NativeSelect>
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending || !target}>
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
    </form>
  );
}
