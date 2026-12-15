"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Check, PackageCheck, Pill, RefreshCw, X } from "lucide-react";
import { MEDICINES, medicinesByCode, RX_DOSE_MAX, RX_NOTE_MAX, RX_QUANTITY_MAX, RX_REASON_MAX, RX_REPEATS_MAX } from "@/config/medicines";
import type { ShownPrescription } from "@/server/prescriptions/prescriptions";
import { askForRepeat, decideRepeatRequest, handOutMedicine, prescribeMedicine, stopMedicine } from "@/server/prescriptions/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";
import { PrescriptionView } from "./prescription-view";

/* ------------------------------------------------------------------ on the patient record */

/**
 * Medicines on a patient record. Doctors prescribe, stop, and answer repeat requests;
 * nurses see everything but do not change it.
 */
export function StaffPrescriptions({
  patientId,
  prescriptions,
  myDepartments,
  isDoctor,
}: {
  patientId: string;
  prescriptions: ShownPrescription[];
  myDepartments: { slug: string; name: string }[];
  isDoctor: boolean;
}) {
  const [writing, setWriting] = useState(false);
  return (
    <Panel title="Medicines">
      {isDoctor &&
        (writing ? (
          <PrescribeForm patientId={patientId} myDepartments={myDepartments} onDone={() => setWriting(false)} />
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

function PrescribeForm({ patientId, myDepartments, onDone }: { patientId: string; myDepartments: { slug: string; name: string }[]; onDone: () => void }) {
  const router = useRouter();
  const [medicine, setMedicine] = useState("");
  const [dose, setDose] = useState("");
  const [quantity, setQuantity] = useState("");
  const [repeats, setRepeats] = useState("0");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [department, setDepartment] = useState(myDepartments[0]?.slug ?? "");
  const { pending, error, run } = useAction();
  const chosen = medicinesByCode[medicine];

  return (
    <form
      noValidate
      aria-label="Prescribe a medicine"
      className="space-y-4 rounded-2xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => prescribeMedicine({ patientId, medicine, dose, quantity, repeatsAllowed: repeats, reason, pharmacyNote: note, department: department || undefined }),
          "Prescription sent to the pharmacy",
          () => {
            onDone();
            router.refresh();
          },
        );
      }}
    >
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
      {request && <DecideRepeat fillId={request.id} />}
      {rx.status === "active" && <StopMedicine prescriptionId={rx.id} />}
    </div>
  );
}

function DecideRepeat({ fillId }: { fillId: string }) {
  const router = useRouter();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  return (
    <div className="space-y-3 rounded-xl bg-coral-50 p-3 dark:bg-orange-950" role="group" aria-label="Repeat request">
      <p className="text-sm font-semibold">A repeat was asked for.</p>
      {declining && (
        <div className="space-y-2">
          <Label htmlFor={`rx-decline-${fillId}`}>Why not? The patient sees this.</Label>
          <Input id={`rx-decline-${fillId}`} maxLength={RX_NOTE_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      )}
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        {!declining && (
          <Button size="sm" disabled={pending} onClick={() => run(() => decideRepeatRequest({ fillId, approve: true }), "Repeat approved", () => router.refresh())}>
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
