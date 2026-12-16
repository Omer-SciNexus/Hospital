"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCheck, ClipboardPen, LoaderCircle, Send, Undo2 } from "lucide-react";
import { HANDOVER_NOTE_MAX, SBAR_PART_MAX, SBAR_PARTS, type SbarKey } from "@/config/stays";
import type { HandoverPatient, HandoverShown, Sbar } from "@/server/stays/handover";
import { confirmHandover, handOverWard, saveSbarNote, takeBackHandover } from "@/server/stays/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Label, NativeSelect, Textarea } from "@/components/ui/form-controls";

/* ------------------------------------------------------------------ SBAR */

export function SbarView({ sbar }: { sbar: Sbar | null }) {
  if (!sbar) return <p className="text-sm text-coral-700 dark:text-orange-300">No SBAR yet.</p>;
  return (
    <div>
      <dl className="space-y-2">
        {SBAR_PARTS.map((part) =>
          sbar[part.key] ? (
            <div key={part.key} className="flex gap-3 text-sm">
              <dt className="flex size-6 shrink-0 items-center justify-center rounded-md bg-brand-50 text-xs font-bold text-brand-800 dark:bg-brand-950 dark:text-brand-200" title={part.label}>
                {part.letter}
                <span className="sr-only"> {part.label}</span>
              </dt>
              <dd className="min-w-0 whitespace-pre-line">{sbar[part.key]}</dd>
            </div>
          ) : null,
        )}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        By {sbar.by}, {sbar.when}
      </p>
    </div>
  );
}

function SbarForm({ patient, onDone }: { patient: HandoverPatient; onDone: () => void }) {
  const router = useRouter();
  const [texts, setTexts] = useState<Record<SbarKey, string>>({
    situation: patient.sbar?.situation ?? "",
    background: patient.sbar?.background ?? "",
    assessment: patient.sbar?.assessment ?? "",
    recommendation: patient.sbar?.recommendation ?? "",
  });
  const { pending, error, run } = useAction();
  return (
    <form
      noValidate
      aria-label={`SBAR for ${patient.name}`}
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveSbarNote({ stayId: patient.stayId, ...texts }), "SBAR saved", () => {
          onDone();
          router.refresh();
        });
      }}
    >
      {SBAR_PARTS.map((part) => {
        const id = `sbar-${patient.stayId}-${part.key}`;
        return (
          <div key={part.key} className="space-y-1">
            <Label htmlFor={id}>
              {part.letter} · {part.label}
            </Label>
            <Textarea id={id} value={texts[part.key]} onChange={(e) => setTexts((t) => ({ ...t, [part.key]: e.target.value }))} maxLength={SBAR_PART_MAX} className="min-h-16" />
            <p className="text-xs text-muted-foreground">{part.hint}</p>
          </div>
        );
      })}
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <ClipboardPen aria-hidden />} Save SBAR
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={onDone}>
          Close
        </Button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ the ward's patients */

export function WardPatients({ wardName, patients }: { wardName: string; patients: HandoverPatient[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Panel title={`Patients in ${wardName}`} description="Keep each SBAR up to date during the shift. Every save is kept; a handover keeps the SBAR as it was at that moment.">
      {patients.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody is in this ward now.</p>
      ) : (
        <ul className="space-y-4" aria-label="Patients">
          {patients.map((p) => (
            <li key={p.stayId} aria-label={p.name} className="rounded-2xl border border-border p-4">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{p.bed ? `Bed ${p.bed}` : "Waiting for a bed"}</p>
                  <Link href={`/dashboard/patients/${p.patientId}`} className="font-bold text-primary underline-offset-4 hover:underline">
                    {p.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {p.age} years · {p.mrn} · since {p.since}
                  </p>
                </div>
                {editing !== p.stayId && (
                  <Button size="sm" variant="soft" onClick={() => setEditing(p.stayId)} disabled={!!editing}>
                    <ClipboardPen aria-hidden /> {p.sbar ? "Update SBAR" : "Write SBAR"}
                  </Button>
                )}
              </div>
              {editing === p.stayId ? <SbarForm patient={p} onDone={() => setEditing(null)} /> : <SbarView sbar={p.sbar} />}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ handovers */

const STATUS: Record<HandoverShown["status"], { label: string; variant: "coral" | "green" | "muted" }> = {
  given: { label: "Waiting for confirmation", variant: "coral" },
  accepted: { label: "Confirmed", variant: "green" },
  withdrawn: { label: "Withdrawn", variant: "muted" },
};

function HandoverItems({ handover }: { handover: HandoverShown }) {
  if (handover.items.length === 0) return <p className="text-sm text-muted-foreground">No patients were in the ward.</p>;
  return (
    <ul className="space-y-3">
      {handover.items.map((i) => (
        <li key={i.stayId} className="rounded-xl bg-muted/50 p-3">
          <p className="mb-2 text-sm font-bold">
            {i.bed ? `Bed ${i.bed}: ` : "No bed: "}
            {i.name}
          </p>
          <SbarView sbar={i.sbar} />
        </li>
      ))}
    </ul>
  );
}

export function IncomingHandovers({ handovers }: { handovers: HandoverShown[] }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  if (handovers.length === 0) return null;
  return (
    <section aria-label="Handovers waiting for you" className="space-y-4">
      {handovers.map((h) => (
        <div key={h.id} role="alert" className="rounded-2xl border-2 border-coral-500 bg-surface p-5">
          <h2 className="font-bold">
            {h.from} handed {h.ward} over to you
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {h.given} · {h.items.length} {h.items.length === 1 ? "patient" : "patients"}
          </p>
          {h.note && <p className="mt-2 text-sm whitespace-pre-line">{h.note}</p>}
          <div className="mt-4">
            <HandoverItems handover={h} />
          </div>
          <FormError message={error} />
          <Button className="mt-4" disabled={pending} onClick={() => run(() => confirmHandover(h.id), "Handover confirmed", () => router.refresh())}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <CheckCheck aria-hidden />} I have received this handover
          </Button>
        </div>
      ))}
    </section>
  );
}

export function GiveHandover({
  wardId,
  wardName,
  nurses,
  mine,
  missingSbar,
}: {
  wardId: string;
  wardName: string;
  nurses: { id: string; name: string }[];
  mine: HandoverShown | null;
  missingSbar: number;
}) {
  const router = useRouter();
  const [toId, setToId] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const { pending, error, setError, run } = useAction();
  const toName = nurses.find((n) => n.id === toId)?.name ?? "";

  if (mine) {
    return (
      <Panel title="Your handover">
        <p className="text-sm">
          You handed {wardName} over to <strong>{mine.to}</strong> ({mine.given}). Waiting for them to confirm.
        </p>
        <FormError message={error} />
        <Button
          size="sm"
          variant="ghost"
          className="mt-3"
          disabled={pending}
          onClick={() => run(() => takeBackHandover(mine.id), "Handover withdrawn", () => router.refresh())}
        >
          <Undo2 aria-hidden /> Withdraw this handover
        </Button>
      </Panel>
    );
  }

  return (
    <Panel title="Hand over this ward" description="At the end of your shift: the incoming nurse gets every patient with their SBAR as it is now, and confirms.">
      <form
        noValidate
        aria-label="Hand over this ward"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          if (!toId) {
            setError("Choose the nurse who takes over");
            return;
          }
          setConfirming(true);
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="handover-to">Incoming nurse</Label>
          <NativeSelect id="handover-to" value={toId} onChange={(e) => setToId(e.target.value)}>
            <option value="">Choose…</option>
            {nurses.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-2">
          <Label htmlFor="handover-note">Note for the whole ward (optional)</Label>
          <Textarea id="handover-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={HANDOVER_NOTE_MAX} className="min-h-16" />
        </div>
        {missingSbar > 0 && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            {missingSbar} {missingSbar === 1 ? "patient has" : "patients have"} no SBAR yet.
          </p>
        )}
        <FormError message={confirming ? "" : error} />
        <Button type="submit" size="sm">
          <Send aria-hidden /> Hand over
        </Button>
      </form>

      <Dialog open={confirming} onOpenChange={(open) => !pending && setConfirming(open)}>
        <DialogContent size="sm">
          <DialogTitle>Hand {wardName} over to {toName}?</DialogTitle>
          <DialogDescription>
            Talk to {toName} about each patient too. The SBAR notes are saved with this handover as they are now, and {toName} confirms that they received it.
          </DialogDescription>
          <FormError message={error} />
          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
              Not yet
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                run(() => handOverWard({ wardId, toId, note }), "Ward handed over", () => {
                  setConfirming(false);
                  setNote("");
                  setToId("");
                  router.refresh();
                })
              }
            >
              {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Send aria-hidden />}
              Yes, hand over
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

export function HandoverHistory({ handovers }: { handovers: HandoverShown[] }) {
  return (
    <Panel title="Earlier handovers">
      {handovers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No handovers yet.</p>
      ) : (
        <ul className="space-y-3" aria-label="Earlier handovers">
          {handovers.map((h) => (
            <li key={h.id}>
              <details className="rounded-xl border border-border p-3">
                <summary className="cursor-pointer text-sm">
                  <span className="font-semibold">
                    {h.from} → {h.to}
                  </span>{" "}
                  <span className="text-muted-foreground">· {h.given}</span> <Badge variant={STATUS[h.status].variant}>{STATUS[h.status].label}</Badge>
                </summary>
                <div className="mt-3 space-y-3">
                  {h.accepted && <p className="text-xs text-muted-foreground">Confirmed {h.accepted}</p>}
                  {h.withdrawn && <p className="text-xs text-muted-foreground">Withdrawn {h.withdrawn}</p>}
                  {h.note && <p className="text-sm whitespace-pre-line">{h.note}</p>}
                  <HandoverItems handover={h} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
