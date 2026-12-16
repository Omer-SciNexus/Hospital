"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Ban, Check, PackageCheck, Pill, RefreshCw, ShieldAlert, X } from "lucide-react";
import { ALLERGY_REASON_MAX, type AllergySeverity } from "@/config/allergies";
import { MEDICINES, medicinesByCode, RX_DOSE_MAX, RX_NOTE_MAX, RX_QUANTITY_MAX, RX_REASON_MAX, RX_REPEATS_MAX } from "@/config/medicines";
import { allergiesMatching, warningText } from "@/lib/allergies/rules";
import type { ShownPrescription } from "@/server/prescriptions/prescriptions";
import { askForRepeat, decideRepeatRequest, handOutMedicine, prescribeMedicine, stopMedicine } from "@/server/prescriptions/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";
import { PrescriptionView } from "./prescription-view";

/* ------------------------------------------------------------------ on the patient record */

/** What the prescribing doctor needs to know: current allergies and alerts. */
export interface RxAllergyContext {
  allergies: { id: string; groupCode: string | null; otherName: string; status: string; label: string; severity: AllergySeverity }[];
  alerts: string[];
  /** A doctor or nurse went through the allergy list with the patient at least once. */
  checked: boolean;
}

/**
 * Medicines on a patient record. Doctors prescribe, stop, and answer repeat requests;
 * nurses see everything but do not change it.
 */
export function StaffPrescriptions({
  patientId,
  prescriptions,
  myDepartments,
  isDoctor,
  safety,
}: {
  patientId: string;
  prescriptions: ShownPrescription[];
  myDepartments: { slug: string; name: string }[];
  isDoctor: boolean;
  safety: RxAllergyContext;
}) {
  const [writing, setWriting] = useState(false);
  return (
    <Panel title="Medicines">
      {isDoctor &&
        (writing ? (
          <PrescribeForm patientId={patientId} myDepartments={myDepartments} safety={safety} onDone={() => setWriting(false)} />
        ) : (
          <Button variant="soft" size="sm" onClick={() => setWriting(true)}>
            <Pill aria-hidden /> Prescribe a medicine
          </Button>
        ))}
      <div className={isDoctor ? "mt-6 space-y-4" : "space-y-4"}>
        {prescriptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No prescriptions yet.</p>
        ) : (
          prescriptions.map((rx) => <PrescriptionView key={rx.id} rx={rx} footer={isDoctor ? <DoctorActions rx={rx} /> : null} />)
        )}
      </div>
    </Panel>
  );
}

/** Allergies and alerts above the prescribing form, so the doctor sees them before choosing. */
function SafetyBox({ safety }: { safety: RxAllergyContext }) {
  const active = safety.allergies;
  return (
    <div aria-label="Allergies and alerts" role="group" className="space-y-1 rounded-xl bg-muted p-3 text-sm">
      <p>
        <strong className="font-semibold">Allergies: </strong>
        {active.length > 0 ? active.map(warningText).join("; ") : safety.checked ? "No known allergies." : "None recorded, not checked with the patient yet."}
      </p>
      {safety.alerts.length > 0 && (
        <p>
          <strong className="font-semibold">Alerts: </strong>
          {safety.alerts.join("; ")}
        </p>
      )}
    </div>
  );
}

function PrescribeForm({ patientId, myDepartments, safety, onDone }: { patientId: string; myDepartments: { slug: string; name: string }[]; safety: RxAllergyContext; onDone: () => void }) {
  const router = useRouter();
  const [medicine, setMedicine] = useState("");
  const [dose, setDose] = useState("");
  const [quantity, setQuantity] = useState("");
  const [repeats, setRepeats] = useState("0");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [department, setDepartment] = useState(myDepartments[0]?.slug ?? "");
  const [allergyOverride, setAllergyOverride] = useState("");
  const { pending, error, run } = useAction();
  const chosen = medicinesByCode[medicine];
  const matches = chosen ? allergiesMatching(chosen.code, safety.allergies) : [];

  return (
    <form
      noValidate
      aria-label="Prescribe a medicine"
      className="space-y-4 rounded-2xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            prescribeMedicine({
              patientId,
              medicine,
              dose,
              quantity,
              repeatsAllowed: repeats,
              reason,
              pharmacyNote: note,
              department: department || undefined,
              allergyOverride: matches.length > 0 ? allergyOverride : "",
            }),
          "Prescription sent to the pharmacy",
          () => {
            onDone();
            router.refresh();
          },
        );
      }}
    >
      <SafetyBox safety={safety} />
      <div className="space-y-2">
        <Label htmlFor="rx-medicine">Medicine</Label>
        <NativeSelect
          id="rx-medicine"
          value={medicine}
          onChange={(e) => {
            const next = medicinesByCode[e.target.value];
            setMedicine(e.target.value);
            // Fill in the usual dose and amount as a start; the doctor can change them.
            if (next) {
              if (!dose) setDose(next.usualDose);
              if (!quantity) setQuantity(String(next.usualQuantity));
            }
          }}
        >
          <option value="">Choose…</option>
          {MEDICINES.map((m) => (
            <option key={m.code} value={m.code}>
              {m.name} {m.strength} ({m.form})
            </option>
          ))}
        </NativeSelect>
      </div>
      {matches.length > 0 && (
        <div role="alert" className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100">
          <p className="flex items-start gap-2 font-semibold">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            Allergy warning: {matches.map(warningText).join("; ")}.
          </p>
          <Label htmlFor="rx-allergy-reason">To prescribe it anyway, write why</Label>
          <Input id="rx-allergy-reason" maxLength={ALLERGY_REASON_MAX} value={allergyOverride} onChange={(e) => setAllergyOverride(e.target.value)} placeholder="For example: tolerated before, discussed with the patient" />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="rx-dose">How to take it</Label>
        <Input id="rx-dose" maxLength={RX_DOSE_MAX} value={dose} onChange={(e) => setDose(e.target.value)} placeholder="For example: 1 tablet once a day" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="rx-quantity">Amount each time{chosen ? ` (${chosen.unit})` : ""}</Label>
          <Input id="rx-quantity" inputMode="numeric" max={RX_QUANTITY_MAX} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="rx-repeats">Repeats allowed</Label>
          <NativeSelect id="rx-repeats" value={repeats} onChange={(e) => setRepeats(e.target.value)}>
            {Array.from({ length: RX_REPEATS_MAX + 1 }, (_, n) => (
              <option key={n} value={String(n)}>
                {n === 0 ? "None" : n}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="rx-reason">What it is for (optional, the patient sees this)</Label>
        <Input id="rx-reason" maxLength={RX_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: blood pressure" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="rx-note">Note for the pharmacy (optional)</Label>
        <Input id="rx-note" maxLength={RX_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {myDepartments.length > 1 && (
        <div className="space-y-2">
          <Label htmlFor="rx-department">For department</Label>
          <NativeSelect id="rx-department" value={department} onChange={(e) => setDepartment(e.target.value)}>
            {myDepartments.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          <Pill aria-hidden /> Prescribe
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Close
        </Button>
      </div>
    </form>
  );
}

/** A doctor's buttons under one prescription: answer an open repeat request, or stop the medicine. */
export function DoctorActions({ rx }: { rx: ShownPrescription }) {
  const request = rx.fills.find((f) => f.status === "requested");
  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      {request && <DecideRepeat fillId={request.id} allergyWarning={rx.allergyNeedsReason ? rx.allergyWarning : []} />}
      {rx.status === "active" && <StopMedicine prescriptionId={rx.id} />}
    </div>
  );
}

function DecideRepeat({ fillId, allergyWarning }: { fillId: string; allergyWarning: string[] }) {
  const router = useRouter();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [allergyOverride, setAllergyOverride] = useState("");
  const { pending, error, run } = useAction();
  return (
    <div className="space-y-3 rounded-xl bg-coral-50 p-3 dark:bg-orange-950" role="group" aria-label="Repeat request">
      <p className="text-sm font-semibold">A repeat was asked for.</p>
      {allergyWarning.length > 0 && !declining && (
        <div className="space-y-2 text-sm">
          <p className="flex items-start gap-2 font-semibold text-red-800 dark:text-red-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            Allergy on the record: {allergyWarning.join("; ")}.
          </p>
          <Label htmlFor={`rx-allergy-${fillId}`}>To approve anyway, write why</Label>
          <Input id={`rx-allergy-${fillId}`} maxLength={ALLERGY_REASON_MAX} value={allergyOverride} onChange={(e) => setAllergyOverride(e.target.value)} />
        </div>
      )}
      {declining && (
        <div className="space-y-2">
          <Label htmlFor={`rx-decline-${fillId}`}>Why not? The patient sees this.</Label>
          <Input id={`rx-decline-${fillId}`} maxLength={RX_NOTE_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      )}
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        {!declining && (
          <Button size="sm" disabled={pending} onClick={() => run(() => decideRepeatRequest({ fillId, approve: true, allergyOverride }), "Repeat approved", () => router.refresh())}>
            <Check aria-hidden /> Approve repeat
          </Button>
        )}
        {declining ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => decideRepeatRequest({ fillId, approve: false, reason }), "Repeat declined", () => router.refresh())}>
            <X aria-hidden /> Decline repeat
          </Button>
        ) : (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setDeclining(true)}>
            <X aria-hidden /> Decline…
          </Button>
        )}
      </div>
    </div>
  );
}

function StopMedicine({ prescriptionId }: { prescriptionId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  if (!open) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <Ban aria-hidden /> Stop this medicine
      </Button>
    );
  }
  return (
    <form
      noValidate
      aria-label="Stop the medicine"
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => stopMedicine({ prescriptionId, reason }), "Medicine stopped", () => router.refresh());
      }}
    >
      <Label htmlFor={`rx-stop-${prescriptionId}`}>Why stop? The patient sees this.</Label>
      <Input id={`rx-stop-${prescriptionId}`} maxLength={RX_NOTE_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Stop the medicine
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Keep it
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ patients and family members */

/** "Ask for a repeat", or why it is not possible now. */
export function RepeatButton({ rx, forAccess }: { rx: ShownPrescription; forAccess?: string }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  if (rx.status !== "active" || rx.repeatsAllowed === 0) return null;
  return (
    <div className="mt-4 space-y-2 border-t border-border pt-4">
      {rx.repeatProblem ? (
        <p className="text-sm text-muted-foreground">{rx.repeatProblem}</p>
      ) : (
        <Button size="sm" variant="soft" disabled={pending} onClick={() => run(() => askForRepeat(rx.id, forAccess), "Repeat asked for. A doctor will look at it.", () => router.refresh())}>
          <RefreshCw aria-hidden /> Ask for a repeat
        </Button>
      )}
      <FormError message={error} />
    </div>
  );
}

/* ------------------------------------------------------------------ pharmacy */

/** The pharmacist hands the medicine out, or cannot (with a reason). */
export function HandOutForm({ fillId }: { fillId: string }) {
  const router = useRouter();
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  return (
    <div className="space-y-3">
      {refusing && (
        <div className="space-y-2">
          <Label htmlFor="ho-reason">Why not? The doctor and the patient see this.</Label>
          <Input id="ho-reason" maxLength={RX_NOTE_MAX} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: not in stock until Monday" />
        </div>
      )}
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        {!refusing && (
          <Button disabled={pending} onClick={() => run(() => handOutMedicine({ fillId, handedOut: true }), "Marked as handed out", () => router.refresh())}>
            <PackageCheck aria-hidden /> Handed out
          </Button>
        )}
        {refusing ? (
          <>
            <Button variant="outline" disabled={pending} onClick={() => run(() => handOutMedicine({ fillId, handedOut: false, reason }), "Marked as not handed out", () => router.refresh())}>
              Not handed out
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setRefusing(false)}>
              Back
            </Button>
          </>
        ) : (
          <Button variant="ghost" disabled={pending} onClick={() => setRefusing(true)}>
            <Ban aria-hidden /> Cannot hand out…
          </Button>
        )}
      </div>
    </div>
  );
}
