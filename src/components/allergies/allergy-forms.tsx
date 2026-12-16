"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BellPlus, Check, ClipboardCheck, Plus, X } from "lucide-react";
import {
  ALERT_NOTE_MAX,
  ALERTS,
  ALLERGY_GROUPS,
  ALLERGY_KINDS,
  ALLERGY_NAME_MAX,
  ALLERGY_REACTION_MAX,
  ALLERGY_REASON_MAX,
  ALLERGY_SEVERITIES,
  type AlertCode,
  type AllergyKind,
  type AllergySeverity,
} from "@/config/allergies";
import type { AllergyOverview, ShownAllergy } from "@/server/allergies/allergies";
import {
  addAllergyToRecord,
  addRecordAlert,
  closeAllergyEntry,
  confirmReportedAllergy,
  endRecordAlert,
  markAllergiesChecked,
  reportMyAllergy,
} from "@/server/allergies/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";
import { AlertItem, AllergyItem, AllergyLists, CheckedLine, isActiveAllergy } from "./allergy-view";

type Fields = { group: string; otherName: string; reaction: string; severity: AllergySeverity };
type Result = { ok: true } | { ok: false; error: string };

/* ------------------------------------------------------------------ one allergy form for everybody */

function AllergyForm({ label, submit, success, onDone }: { label: string; submit: (fields: Fields) => Promise<Result>; success: string; onDone: () => void }) {
  const router = useRouter();
  const [group, setGroup] = useState("");
  const [otherName, setOtherName] = useState("");
  const [reaction, setReaction] = useState("");
  const [severity, setSeverity] = useState<AllergySeverity>("unknown");
  const { pending, error, run } = useAction();
  const kinds = Object.entries(ALLERGY_KINDS) as [AllergyKind, string][];

  return (
    <form
      noValidate
      aria-label={label}
      className="space-y-4 rounded-2xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => submit({ group, otherName, reaction, severity }), success, () => {
          onDone();
          router.refresh();
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="al-group">Allergic to</Label>
        <NativeSelect id="al-group" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Choose…</option>
          {kinds.map(([kind, name]) => (
            <optgroup key={kind} label={name}>
              {ALLERGY_GROUPS.filter((g) => g.kind === kind).map((g) => (
                <option key={g.code} value={g.code}>
                  {g.label}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="other">Something else (type it)</option>
        </NativeSelect>
      </div>
      {group === "other" && (
        <div className="space-y-2">
          <Label htmlFor="al-other">What is it?</Label>
          <Input id="al-other" maxLength={ALLERGY_NAME_MAX} value={otherName} onChange={(e) => setOtherName(e.target.value)} placeholder="For example: kiwi, or the name of a medicine" />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="al-reaction">What happens (optional)</Label>
          <Input id="al-reaction" maxLength={ALLERGY_REACTION_MAX} value={reaction} onChange={(e) => setReaction(e.target.value)} placeholder="For example: rash, swelling" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="al-severity">How bad</Label>
          <NativeSelect id="al-severity" value={severity} onChange={(e) => setSeverity(e.target.value as AllergySeverity)}>
            {Object.entries(ALLERGY_SEVERITIES).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          <Plus aria-hidden /> {label}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Close
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ on the patient record (doctors and nurses) */

/** Allergies and alerts on a patient's record. Doctors and nurses add, confirm, remove and check. */
export function StaffAllergies({ patientId, overview }: { patientId: string; overview: AllergyOverview }) {
  const router = useRouter();
  const [adding, setAdding] = useState<"" | "allergy" | "alert">("");
  const { pending, error, run } = useAction();
  const activeAlerts = overview.alerts.filter((a) => !a.ended);
  const active = overview.allergies.filter(isActiveAllergy);
  const earlier = overview.allergies.filter((a) => !isActiveAllergy(a));
  const endedAlerts = overview.alerts.filter((a) => a.ended);

  return (
    <Panel title="Allergies & alerts">
      <div className="space-y-4">
        {activeAlerts.length > 0 && (
          <ul className="space-y-2" aria-label="Alerts">
            {activeAlerts.map((a) => (
              <AlertItem key={a.id} alert={a}>
                <EndAlert alertId={a.id} />
              </AlertItem>
            ))}
          </ul>
        )}
        {active.length > 0 ? (
          <ul className="space-y-2" aria-label="Allergies">
            {active.map((a) => (
              <AllergyItem key={a.id} allergy={a}>
                <AllergyActions allergy={a} />
              </AllergyItem>
            ))}
          </ul>
        ) : null}
        <CheckedLine overview={overview} />
        <FormError message={error} />

        {adding === "allergy" ? (
          <AllergyForm label="Add the allergy" success="Allergy added" submit={(f) => addAllergyToRecord({ patientId, ...f })} onDone={() => setAdding("")} />
        ) : adding === "alert" ? (
          <AlertForm patientId={patientId} onDone={() => setAdding("")} />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="soft" onClick={() => setAdding("allergy")}>
              <Plus aria-hidden /> Add an allergy
            </Button>
            <Button size="sm" variant="soft" onClick={() => setAdding("alert")}>
              <BellPlus aria-hidden /> Add an alert
            </Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => markAllergiesChecked(patientId), "Marked as checked", () => router.refresh())}>
              <ClipboardCheck aria-hidden /> {active.length === 0 ? "Checked: no known allergies" : "Checked with the patient"}
            </Button>
          </div>
        )}

        {earlier.length + endedAlerts.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-semibold">Earlier entries ({earlier.length + endedAlerts.length})</summary>
            <ul className="mt-2 space-y-2">
              {earlier.map((a) => (
                <AllergyItem key={a.id} allergy={a} />
              ))}
              {endedAlerts.map((a) => (
                <AlertItem key={a.id} alert={a} />
              ))}
            </ul>
          </details>
        )}
      </div>
    </Panel>
  );
}

/** Under one allergy: confirm or not (reported by the patient), or remove (on the record). */
function AllergyActions({ allergy }: { allergy: ShownAllergy }) {
  const router = useRouter();
  const [mode, setMode] = useState<"" | "confirm" | "close">("");
  const [reaction, setReaction] = useState(allergy.reaction);
  const [severity, setSeverity] = useState<AllergySeverity>(allergy.severity);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  const reported = allergy.status === "reported";
  const done = () => {
    setMode("");
    router.refresh();
  };

  if (mode === "confirm") {
    return (
      <form
        noValidate
        aria-label="Confirm the allergy"
        className="mt-3 space-y-3 border-t border-border pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => confirmReportedAllergy({ allergyId: allergy.id, reaction, severity }), "Allergy confirmed", done);
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`al-c-reaction-${allergy.id}`}>What happens</Label>
            <Input id={`al-c-reaction-${allergy.id}`} maxLength={ALLERGY_REACTION_MAX} value={reaction} onChange={(e) => setReaction(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`al-c-severity-${allergy.id}`}>How bad</Label>
            <NativeSelect id={`al-c-severity-${allergy.id}`} value={severity} onChange={(e) => setSeverity(e.target.value as AllergySeverity)}>
              {Object.entries(ALLERGY_SEVERITIES).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        <FormError message={error} />
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={pending}>
            <Check aria-hidden /> Confirm
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode("")} disabled={pending}>
            Back
          </Button>
        </div>
      </form>
    );
  }

  if (mode === "close") {
    return (
      <form
        noValidate
        aria-label={reported ? "Do not add the allergy" : "Remove the allergy"}
        className="mt-3 space-y-2 border-t border-border pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => closeAllergyEntry({ allergyId: allergy.id, reason }), reported ? "Not added to the record" : "Allergy removed", done);
        }}
      >
        <Label htmlFor={`al-close-${allergy.id}`}>Why? The patient sees this.</Label>
        <Input
          id={`al-close-${allergy.id}`}
          maxLength={ALLERGY_REASON_MAX}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={reported ? "For example: a side effect, not an allergy" : "For example: allergy test negative"}
        />
        <FormError message={error} />
        <div className="flex gap-2">
          <Button type="submit" size="sm" variant="outline" disabled={pending}>
            {reported ? "Do not add it" : "Remove it"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode("")} disabled={pending}>
            Back
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
      {reported && (
        <Button size="sm" variant="soft" onClick={() => setMode("confirm")}>
          <Check aria-hidden /> Confirm…
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => setMode("close")}>
        <X aria-hidden /> {reported ? "Do not add…" : "Remove…"}
      </Button>
    </div>
  );
}

function AlertForm({ patientId, onDone }: { patientId: string; onDone: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label="Add an alert"
      className="space-y-4 rounded-2xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addRecordAlert({ patientId, code: code as AlertCode, note }), "Alert added", () => {
          onDone();
          router.refresh();
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="alert-code">Alert</Label>
        <NativeSelect id="alert-code" value={code} onChange={(e) => setCode(e.target.value)}>
          <option value="">Choose…</option>
          {Object.entries(ALERTS).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-2">
        <Label htmlFor="alert-note">Note (optional)</Label>
        <Input id="alert-note" maxLength={ALERT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: language Turkish" />
      </div>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          <BellPlus aria-hidden /> Add the alert
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Close
        </Button>
      </div>
    </form>
  );
}

function EndAlert({ alertId }: { alertId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  if (!open) {
    return (
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOpen(true)}>
        <X aria-hidden /> End alert…
      </Button>
    );
  }
  return (
    <form
      noValidate
      aria-label="End the alert"
      className="mt-2 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => endRecordAlert({ alertId, reason }), "Alert ended", () => router.refresh());
      }}
    >
      <Label htmlFor={`alert-end-${alertId}`}>Why (optional)</Label>
      <Input id={`alert-end-${alertId}`} maxLength={ALLERGY_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          End the alert
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Keep it
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ patients and family members */

/** The patient's (or cared-for person's) allergies and alerts, with "Tell us about an allergy" when they may act. */
export function PatientAllergies({ overview, canReport, forAccess, name }: { overview: AllergyOverview; canReport: boolean; forAccess?: string; name?: string }) {
  const [adding, setAdding] = useState(false);
  return (
    <Panel title="Allergies & alerts">
      <AllergyLists overview={overview} />
      {canReport && (
        <div className="mt-4 border-t border-border pt-4">
          {adding ? (
            <AllergyForm label="Send to the care team" success="Thank you. A doctor or nurse will check it." submit={(f) => reportMyAllergy(f, forAccess)} onDone={() => setAdding(false)} />
          ) : (
            <>
              <Button size="sm" variant="soft" onClick={() => setAdding(true)}>
                <Plus aria-hidden /> Tell us about an allergy
              </Button>
              <p className="mt-2 text-xs text-muted-foreground">
                {name ? `${name}'s` : "Your"} care team checks it before it goes on the record. In an emergency, call 112.
              </p>
            </>
          )}
        </div>
      )}
    </Panel>
  );
}
