"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, BedDouble, DoorOpen, FilePen, LogIn, Undo2 } from "lucide-react";
import { CANCEL_REASON_MAX, DESTINATIONS, STAY_REASON_MAX, type Destination } from "@/config/stays";
import type { StayInfo, WardChoice } from "@/server/stays/stays";
import { admitToWard, cancelAdmission, dischargePatient, moveToBed } from "@/server/stays/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label, NativeSelect, Textarea } from "@/components/ui/form-controls";

type Mode = "admit" | "move" | "discharge" | "cancel" | null;

/**
 * The hospital stay panel on a patient record. Doctors admit, discharge and cancel a mistaken
 * admission; doctors and nurses give and change beds.
 */
export function StaffStay({
  patientId,
  current,
  past,
  wards,
  role,
}: {
  patientId: string;
  current: StayInfo | null;
  past: StayInfo[];
  wards: WardChoice[];
  role: "doctor" | "nurse";
}) {
  const [mode, setMode] = useState<Mode>(null);
  const isDoctor = role === "doctor";
  const close = () => setMode(null);

  return (
    <Panel title="Hospital stay" id="stay">
      {current ? (
        <div>
          <p className="flex flex-wrap items-center gap-2">
            <Badge variant="blue">In hospital</Badge>
            <span className="text-sm font-semibold">since {current.admittedDay}</span>
          </p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm" aria-label="Current stay">
            <dt className="text-muted-foreground">Ward</dt>
            <dd className="font-semibold">
              {current.ward} <span className="font-normal text-muted-foreground">· {current.departmentName}</span>
            </dd>
            <dt className="text-muted-foreground">Bed</dt>
            <dd className="font-semibold">{current.bed ?? <span className="text-coral-700 dark:text-orange-300">Waiting for a bed</span>}</dd>
            <dt className="text-muted-foreground">Admitted</dt>
            <dd>
              {current.admitted}, by {current.admittedBy}
            </dd>
            {current.reason && (
              <>
                <dt className="text-muted-foreground">Reason</dt>
                <dd className="whitespace-pre-line">{current.reason}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Letter</dt>
            <dd>
              <LetterState stay={current} isDoctor={isDoctor} />
            </dd>
          </dl>
          {current.moves.length > 1 && <Moves stay={current} />}

          {mode === "move" ? (
            <MoveForm stay={current} wards={wards} role={role} onDone={close} />
          ) : mode === "discharge" ? (
            <DischargeForm stay={current} onDone={close} />
          ) : mode === "cancel" ? (
            <CancelForm stay={current} onDone={close} />
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="soft" onClick={() => setMode("move")}>
                <ArrowRightLeft aria-hidden /> {current.bed ? "Change bed or ward" : "Give a bed"}
              </Button>
              {isDoctor && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setMode("discharge")}>
                    <DoorOpen aria-hidden /> Discharge
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setMode("cancel")}>
                    <Undo2 aria-hidden /> Admitted by mistake…
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      ) : mode === "admit" ? (
        <AdmitForm patientId={patientId} wards={wards} onDone={close} />
      ) : (
        <div>
          <p className="text-sm text-muted-foreground">Not in hospital now.</p>
          {isDoctor && (
            <Button size="sm" variant="soft" className="mt-3" onClick={() => setMode("admit")}>
              <LogIn aria-hidden /> Admit to a ward
            </Button>
          )}
        </div>
      )}

      {past.length > 0 && (
        <section aria-label="Earlier stays" className="mt-5 border-t border-border pt-4">
          <h3 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">Earlier stays</h3>
          <ul className="mt-2 space-y-3 text-sm">
            {past.map((s) => (
              <li key={s.id} aria-label={`Stay from ${s.admittedDay}`}>
                {s.cancelled ? (
                  <>
                    <p className="text-muted-foreground line-through">
                      {s.ward} · {s.admittedDay}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <Badge variant="muted">Cancelled</Badge> {s.cancelled.when} by {s.cancelled.by}: {s.cancelled.reason}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold">
                      {s.ward} · {s.admittedDay} to {s.discharged?.day}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Discharged to: {s.discharged?.destination}, by {s.discharged?.by}. Letter: <LetterState stay={s} isDoctor={isDoctor} />
                    </p>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </Panel>
  );
}

function LetterState({ stay, isDoctor }: { stay: StayInfo; isDoctor: boolean }) {
  if (stay.letter?.state === "signed") return <span>Signed by {stay.letter.by}</span>;
  if (stay.letter?.state === "draft") return <span>Draft by {stay.letter.by}</span>;
  return (
    <span>
      Not written yet
      {isDoctor && (
        <>
          {" · "}
          <Link href={`?letter=${stay.id}#notes`} className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline">
            <FilePen className="size-3.5" aria-hidden /> Write the discharge letter
          </Link>
        </>
      )}
    </span>
  );
}

function Moves({ stay }: { stay: StayInfo }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold text-primary">Bed and ward changes ({stay.moves.length - 1})</summary>
      <ol className="mt-2 space-y-1 text-muted-foreground">
        {stay.moves.map((m, i) => (
          <li key={m.id}>
            {m.when}: {i === 0 ? "admitted to" : "moved to"} {m.ward}
            {m.bed ? `, bed ${m.bed}` : ", no bed"} ({m.by})
          </li>
        ))}
      </ol>
    </details>
  );
}

/* ------------------------------------------------------------------ forms */

function WardAndBed({
  wards,
  wardId,
  bedId,
  onWard,
  onBed,
  keepBed,
}: {
  wards: WardChoice[];
  wardId: string;
  bedId: string;
  onWard: (id: string) => void;
  onBed: (id: string) => void;
  /** The bed the patient is in now, offered as "stay in this bed" when the ward does not change. */
  keepBed?: { wardId: string; id: string; label: string } | null;
}) {
  const ward = wards.find((w) => w.id === wardId);
  const beds = [...(keepBed && keepBed.wardId === wardId ? [{ id: keepBed.id, label: `${keepBed.label} (now)` }] : []), ...(ward?.freeBeds ?? [])];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="stay-ward">Ward</Label>
        <NativeSelect
          id="stay-ward"
          value={wardId}
          onChange={(e) => {
            onWard(e.target.value);
            onBed("");
          }}
        >
          <option value="">Choose…</option>
          {wards.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.departmentName}) · {w.freeBeds.length} free {w.freeBeds.length === 1 ? "bed" : "beds"}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-2">
        <Label htmlFor="stay-bed">Bed</Label>
        <NativeSelect id="stay-bed" value={bedId} onChange={(e) => onBed(e.target.value)} disabled={!ward}>
          <option value="">No bed yet (waiting for a bed)</option>
          {beds.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}

function FormButtons({ pending, label, icon, onClose }: { pending: boolean; label: string; icon: React.ReactNode; onClose: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="submit" size="sm" disabled={pending}>
        {icon} {label}
      </Button>
      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={onClose}>
        Close
      </Button>
    </div>
  );
}

function AdmitForm({ patientId, wards, onDone }: { patientId: string; wards: WardChoice[]; onDone: () => void }) {
  const router = useRouter();
  const [wardId, setWardId] = useState("");
  const [bedId, setBedId] = useState("");
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label="Admit to a ward"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => admitToWard({ patientId, wardId, bedId, reason }), "Patient admitted", () => {
          onDone();
          router.refresh();
        });
      }}
    >
      {wards.length === 0 ? (
        <p className="text-sm text-muted-foreground">No ward is open. An admin sets up wards and beds.</p>
      ) : (
        <WardAndBed wards={wards} wardId={wardId} bedId={bedId} onWard={setWardId} onBed={setBedId} />
      )}
      <div className="space-y-2">
        <Label htmlFor="stay-reason">Reason for admission</Label>
        <Textarea id="stay-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={STAY_REASON_MAX} className="min-h-16" />
        <p className="text-xs text-muted-foreground">For staff. The patient sees the ward and the dates, not this reason.</p>
      </div>
      <p className="text-xs text-muted-foreground">The ward&apos;s department starts caring for the patient, so its doctors and nurses can open this record.</p>
      <FormError message={error} />
      <FormButtons pending={pending} label="Admit" icon={<LogIn aria-hidden />} onClose={onDone} />
    </form>
  );
}

function MoveForm({ stay, wards, role, onDone }: { stay: StayInfo; wards: WardChoice[]; role: "doctor" | "nurse"; onDone: () => void }) {
  const router = useRouter();
  // Nurses move patients within the department; a move to another department is a doctor's decision.
  const allowed = role === "doctor" ? wards : wards.filter((w) => w.department === stay.department);
  const [wardId, setWardId] = useState(stay.wardId);
  const [bedId, setBedId] = useState(stay.bedId ?? "");
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label="Change bed or ward"
      className="mt-4 space-y-4 rounded-2xl border border-primary/30 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => moveToBed({ stayId: stay.id, wardId, bedId }), "Bed changed", () => {
          onDone();
          router.refresh();
        });
      }}
    >
      <WardAndBed
        wards={allowed}
        wardId={wardId}
        bedId={bedId}
        onWard={setWardId}
        onBed={setBedId}
        keepBed={stay.bedId && stay.bed ? { wardId: stay.wardId, id: stay.bedId, label: stay.bed } : null}
      />
      {role === "nurse" && <p className="text-xs text-muted-foreground">Only wards of {stay.departmentName}. A doctor moves patients to another department.</p>}
      <FormError message={error} />
      <FormButtons pending={pending} label="Save" icon={<BedDouble aria-hidden />} onClose={onDone} />
    </form>
  );
}

function DischargeForm({ stay, onDone }: { stay: StayInfo; onDone: () => void }) {
  const router = useRouter();
  const [destination, setDestination] = useState("");
  const [endCare, setEndCare] = useState(false);
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label="Discharge"
      className="mt-4 space-y-4 rounded-2xl border border-primary/30 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => dischargePatient({ stayId: stay.id, destination: destination as Destination, endCare }), "Patient discharged", () => {
          onDone();
          router.refresh();
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="stay-destination">Goes to</Label>
        <NativeSelect id="stay-destination" value={destination} onChange={(e) => setDestination(e.target.value)}>
          <option value="">Choose…</option>
          {Object.entries(DESTINATIONS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input id="stay-end-care" type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={endCare} onChange={(e) => setEndCare(e.target.checked)} />
        <span>
          Also end {stay.departmentName}&apos;s care: the patient leaves the department&apos;s patient list. Leave this off when the department still follows the
          patient up, or the discharge letter is not signed yet.
        </span>
      </label>
      {stay.letter?.state !== "signed" && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          The discharge letter is not signed yet. You can sign it after the discharge too.
        </p>
      )}
      <FormError message={error} />
      <FormButtons pending={pending} label="Discharge patient" icon={<DoorOpen aria-hidden />} onClose={onDone} />
    </form>
  );
}

function CancelForm({ stay, onDone }: { stay: StayInfo; onDone: () => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label="Cancel admission"
      className="mt-4 space-y-4 rounded-2xl border border-red-300 p-4 dark:border-red-800"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => cancelAdmission({ stayId: stay.id, reason }), "Admission cancelled", () => {
          onDone();
          router.refresh();
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="stay-cancel-reason">Why was this admission a mistake?</Label>
        <Textarea id="stay-cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={CANCEL_REASON_MAX} className="min-h-16" />
        <p className="text-xs text-muted-foreground">The stay stays on the record for staff, crossed out. The patient does not see it.</p>
      </div>
      <FormError message={error} />
      <FormButtons pending={pending} label="Cancel this admission" icon={<Undo2 aria-hidden />} onClose={onDone} />
    </form>
  );
}
