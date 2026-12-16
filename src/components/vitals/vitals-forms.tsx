"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Check, Plus, Siren, X } from "lucide-react";
import { CONSCIOUSNESS, NEWS_BANDS, VITAL_LIMITS, VITALS_NOTE_MAX, VITALS_REASON_MAX, type Consciousness, type VitalField } from "@/config/vitals";
import { news2 } from "@/lib/vitals/rules";
import type { PatientVitals, StaffVitals } from "@/server/vitals/vitals";
import { addVitalSigns, markScoreSeen, markVitalSignsInError } from "@/server/vitals/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/form-controls";
import { NewsBadge, VitalsCharts, VitalsList } from "./vitals-view";

/* ------------------------------------------------------------------ the form */

type Typed = Record<VitalField, string>;
const EMPTY: Typed = { respRate: "", spo2: "", systolic: "", diastolic: "", pulse: "", temperature: "", weightKg: "", painScore: "" };

/** "" → null, "36,8" → 36.8, anything else that is not a number → NaN (the form says so). */
const toNumber = (text: string) => (text.trim() === "" ? null : Number(text.trim().replace(",", ".")));

function VitalsForm({ patientId, onDone }: { patientId: string; onDone: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState<Typed>(EMPTY);
  const [onOxygen, setOnOxygen] = useState(false);
  const [consciousness, setConsciousness] = useState<"" | Consciousness>("");
  const [note, setNote] = useState("");
  const [day, setDay] = useState<"today" | "yesterday">("today");
  const [time, setTime] = useState("");
  const { pending, error, setError, run } = useAction();

  const numbers = Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, toNumber(v)])) as Record<VitalField, number | null>;
  const finite = (n: number | null) => (n === null || Number.isNaN(n) ? null : n);
  const preview = news2({
    respRate: finite(numbers.respRate),
    spo2: finite(numbers.spo2),
    onOxygen,
    systolic: finite(numbers.systolic),
    pulse: finite(numbers.pulse),
    consciousness: consciousness || null,
    temperature: finite(numbers.temperature),
  });
  const set = (key: VitalField) => (e: React.ChangeEvent<HTMLInputElement>) => setTyped((t) => ({ ...t, [key]: e.target.value }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const bad = (Object.keys(numbers) as VitalField[]).find((k) => Number.isNaN(numbers[k]));
    if (bad) {
      setError(`Please type a number for ${VITAL_LIMITS[bad].label.toLowerCase()}`);
      return;
    }
    run(
      () =>
        addVitalSigns({
          patientId,
          ...numbers,
          onOxygen,
          consciousness: consciousness || null,
          note,
          measuredDay: day,
          measuredTime: time,
        }),
      "Vital signs saved",
      () => {
        onDone();
        router.refresh();
      },
    );
  }

  const field = (key: VitalField, id: string, step: string) => (
    <div key={key} className="space-y-1">
      <Label htmlFor={id}>
        {VITAL_LIMITS[key].label} <span className="font-normal text-muted-foreground">({VITAL_LIMITS[key].unit})</span>
      </Label>
      <Input id={id} inputMode="decimal" step={step} value={typed[key]} onChange={set(key)} autoComplete="off" />
    </div>
  );

  return (
    <form noValidate aria-label="Record vital signs" className="space-y-4 rounded-2xl border border-border p-4" onSubmit={submit}>
      <p className="text-xs text-muted-foreground">Fill in what you measured. NEWS2 needs breathing, SpO2, blood pressure, pulse, how awake and temperature.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {field("respRate", "vs-resp", "1")}
        {field("spo2", "vs-spo2", "1")}
        <label className="flex items-center gap-3 self-end rounded-xl border border-border px-3 py-2.5 text-sm">
          <input id="vs-oxygen" type="checkbox" className="size-4 accent-[var(--primary)]" checked={onOxygen} onChange={(e) => setOnOxygen(e.target.checked)} />
          On oxygen
        </label>
        {field("systolic", "vs-sys", "1")}
        {field("diastolic", "vs-dia", "1")}
        {field("pulse", "vs-pulse", "1")}
        <div className="space-y-1">
          <Label htmlFor="vs-acvpu">How awake (ACVPU)</Label>
          <NativeSelect id="vs-acvpu" value={consciousness} onChange={(e) => setConsciousness(e.target.value as "" | Consciousness)}>
            <option value="">Not checked</option>
            {Object.entries(CONSCIOUSNESS).map(([code, text]) => (
              <option key={code} value={code}>
                {code}: {text}
              </option>
            ))}
          </NativeSelect>
        </div>
        {field("temperature", "vs-temp", "0.1")}
        {field("weightKg", "vs-weight", "0.1")}
        {field("painScore", "vs-pain", "1")}
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="space-y-1">
          <Label htmlFor="vs-note">Note (optional, the patient sees it)</Label>
          <Input id="vs-note" maxLength={VITALS_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: 2 litres of oxygen, after walking" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="vs-day">Measured</Label>
          <NativeSelect id="vs-day" value={day} onChange={(e) => setDay(e.target.value as "today" | "yesterday")}>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="vs-time">At (empty = now)</Label>
          <Input id="vs-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      </div>
      <p className="text-sm" aria-live="polite">
        {preview ? (
          <>
            NEWS2 <strong>{preview.score}</strong> · {NEWS_BANDS[preview.band].label}. {preview.band !== "low" && NEWS_BANDS[preview.band].action}
          </>
        ) : (
          <span className="text-muted-foreground">No NEWS2 score yet: not all values are filled in.</span>
        )}
      </p>
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          <Check aria-hidden /> Save vital signs
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Close
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ on the patient record (doctors and nurses) */

/** Vital signs on a patient's record: record a set, charts, the review, entered in error. */
export function StaffVitals({ patientId, sets, isDoctor }: { patientId: string; sets: StaffVitals[]; isDoctor: boolean }) {
  const [adding, setAdding] = useState(false);
  const waiting = sets.filter((v) => v.needsReview);
  const latest = sets.find((v) => !v.enteredInError);

  return (
    <Panel title="Vital signs">
      <div className="space-y-4">
        {waiting.length > 0 && <ReviewBox patientId={patientId} waiting={waiting} isDoctor={isDoctor} />}
        {latest ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Latest set {latest.when}</span>
            <NewsBadge v={latest} />
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No vital signs recorded yet.</p>
        )}
        {adding ? (
          <VitalsForm patientId={patientId} onDone={() => setAdding(false)} />
        ) : (
          <Button size="sm" variant="soft" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Record vital signs
          </Button>
        )}
        <VitalsCharts sets={sets} />
        {sets.length > 0 && <VitalsList sets={sets} actions={(v) => (v.enteredInError ? null : <MarkInError vitalsId={v.id} />)} />}
      </div>
    </Panel>
  );
}

function ReviewBox({ patientId, waiting, isDoctor }: { patientId: string; waiting: StaffVitals[]; isDoctor: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const { pending, error, run } = useAction();
  const newest = waiting[0]!;
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100">
      <p className="flex items-center gap-2 font-semibold">
        <Siren className="size-4 shrink-0" aria-hidden />
        <span>
          Needs review by a doctor: NEWS2 {newest.news2} ({newest.bandLabel}) {newest.when}
          {waiting.length > 1 ? `, and ${waiting.length - 1} earlier set${waiting.length > 2 ? "s" : ""}` : ""}
        </span>
      </p>
      {isDoctor ? (
        <form
          noValidate
          aria-label="Mark the score as seen"
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => markScoreSeen({ patientId, note }), "Marked as seen", () => router.refresh());
          }}
        >
          <Label htmlFor="vs-review-note">What you decided (optional, staff only)</Label>
          <Input id="vs-review-note" maxLength={VITALS_REASON_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: seen, fluids started, check again in 1 hour" />
          <FormError message={error} />
          <Button type="submit" size="sm" disabled={pending}>
            <Check aria-hidden /> I have seen the patient
          </Button>
        </form>
      ) : (
        <p className="mt-2">Waiting for a doctor. If you are worried, or the patient gets worse, call the doctor now.</p>
      )}
    </div>
  );
}

function MarkInError({ vitalsId }: { vitalsId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { pending, error, run } = useAction();
  if (!open) {
    return (
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOpen(true)}>
        <X aria-hidden /> Entered in error…
      </Button>
    );
  }
  return (
    <form
      noValidate
      aria-label="Mark as entered in error"
      className="mt-3 space-y-2 border-t border-border pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => markVitalSignsInError({ vitalsId, reason }), "Marked as entered in error", () => router.refresh());
      }}
    >
      <Label htmlFor={`vs-error-${vitalsId}`}>What was wrong? The patient sees this.</Label>
      <Input id={`vs-error-${vitalsId}`} maxLength={VITALS_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: wrong patient, typing mistake" />
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Mark as entered in error
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Back
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ patients and family members */

/** Values and charts, without the warning score. */
export function PatientVitalsPanel({ sets, empty = "No vital signs recorded yet." }: { sets: PatientVitals[]; empty?: string }) {
  return (
    <Panel title="Vital signs">
      {sets.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Activity className="size-4" aria-hidden /> {empty}
        </p>
      ) : (
        <div className="space-y-4">
          <VitalsCharts sets={sets} />
          <VitalsList sets={sets} />
        </div>
      )}
    </Panel>
  );
}
