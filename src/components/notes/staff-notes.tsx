"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, LoaderCircle, PenLine, Save, Send, Trash2 } from "lucide-react";
import { CORRECTION_MAX, NOTE_FIELD_MAX, NOTE_FIELDS, type NoteFieldKey } from "@/config/notes";
import type { NoteVisitChoice, StaffNote } from "@/lib/notes/types";
import { correctVisitNote, deleteVisitNoteDraft, saveVisitNote } from "@/server/notes/actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Label, NativeSelect, Textarea } from "@/components/ui/form-controls";
import { NoteView } from "./note-view";

type Texts = Record<NoteFieldKey, string>;
const EMPTY: Texts = { summary: "", diagnosis: "", treatment: "", nextSteps: "" };

/**
 * Visit notes on a patient record, for doctors and nurses who may open it.
 * Drafts are only seen by their author. Signing shares the note with the patient
 * and makes it final; the author can then only add dated corrections.
 */
export function StaffNotes({
  patientId,
  notes,
  visits,
  myDepartments,
  defaultVisitId,
  letterStays = [],
  letterFor = null,
}: {
  patientId: string;
  notes: StaffNote[];
  visits: NoteVisitChoice[];
  myDepartments: { slug: string; name: string }[];
  defaultVisitId: string | null;
  /** Doctors: hospital stays that still need a discharge letter. */
  letterStays?: { id: string; label: string }[];
  /** Open a new discharge letter for this stay at once (from the hospital stay panel). */
  letterFor?: string | null;
}) {
  // "new" for a new note, a note id when editing a draft, null when no form is open.
  const [editing, setEditing] = useState<string | null>(letterFor && letterStays.some((s) => s.id === letterFor) ? "new" : null);
  const draft = editing && editing !== "new" ? notes.find((n) => n.id === editing) : undefined;

  return (
    <Panel title="Visit notes" id="notes">
      {editing ? (
        <NoteForm
          key={editing}
          patientId={patientId}
          draft={draft}
          visits={visits}
          letterStays={letterStays}
          myDepartments={myDepartments}
          defaultChoice={letterFor && letterStays.some((s) => s.id === letterFor) ? `stay:${letterFor}` : (defaultVisitId ?? "")}
          onDone={() => setEditing(null)}
        />
      ) : (
        <Button variant="soft" size="sm" onClick={() => setEditing("new")}>
          <FilePlus2 aria-hidden /> Write a note
        </Button>
      )}

      <div className="mt-6 space-y-4">
        {notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No visit notes yet.</p>
        ) : (
          notes
            .filter((n) => n.id !== editing)
            .map((n) => <NoteView key={n.id} note={n} footer={n.isMine ? <MyNoteActions note={n} onEdit={() => setEditing(n.id)} busy={!!editing} /> : null} />)
        )}
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ the form */

function NoteForm({
  patientId,
  draft,
  visits,
  letterStays,
  myDepartments,
  defaultChoice,
  onDone,
}: {
  patientId: string;
  draft?: StaffNote;
  visits: NoteVisitChoice[];
  letterStays: { id: string; label: string }[];
  myDepartments: { slug: string; name: string }[];
  defaultChoice: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [texts, setTexts] = useState<Texts>(draft ? { summary: draft.summary, diagnosis: draft.diagnosis, treatment: draft.treatment, nextSteps: draft.nextSteps } : EMPTY);
  // A visit id, "stay:<id>" for a discharge letter, or "" for no visit.
  const [choice, setChoice] = useState(draft ? (draft.stayId ? `stay:${draft.stayId}` : (draft.appointmentId ?? "")) : defaultChoice);
  const stayId = choice.startsWith("stay:") ? choice.slice(5) : "";
  const visitId = stayId ? "" : choice;
  const isLetter = !!stayId;
  const [department, setDepartment] = useState(draft?.departmentSlug ?? (myDepartments.length === 1 ? myDepartments[0].slug : ""));
  const [confirming, setConfirming] = useState(false);
  const { pending, error, setError, run } = useAction();

  const input = () => ({ patientId, noteId: draft?.id, appointmentId: visitId, stayId, department: visitId || stayId ? undefined : department, ...texts });
  const save = (sign: boolean) =>
    run(() => saveVisitNote(input(), sign), sign ? "Note signed and shared with the patient" : "Draft saved", () => {
      setConfirming(false);
      onDone();
      router.refresh();
    });

  return (
    <form
      noValidate
      aria-label={draft ? "Edit draft note" : isLetter ? "New discharge letter" : "New visit note"}
      className="space-y-5 rounded-2xl border border-primary/30 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="note-visit">About</Label>
          <NativeSelect id="note-visit" value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">No visit (for example, a phone call)</option>
            {visits.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
            {/* A saved draft keeps its stay, even when the list no longer offers it. */}
            {draft?.stayId && !letterStays.some((s) => s.id === draft.stayId) && <option value={`stay:${draft.stayId}`}>Discharge letter · {draft.stay}</option>}
            {letterStays.map((s) => (
              <option key={s.id} value={`stay:${s.id}`}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
          <p className="text-xs text-muted-foreground">
            {isLetter ? "The patient reads the discharge letter in the portal once you sign it." : "Checked-in visits of the last 60 days."}
          </p>
        </div>
        {!visitId && !isLetter && myDepartments.length > 1 && (
          <div className="space-y-2">
            <Label htmlFor="note-department">Department</Label>
            <NativeSelect id="note-department" value={department} onChange={(e) => setDepartment(e.target.value)}>
              <option value="">Choose…</option>
              {myDepartments.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
      </div>

      {NOTE_FIELDS.map((field) => (
        <div key={field.key} className="space-y-2">
          <Label htmlFor={`note-${field.key}`}>{field.label}</Label>
          <Textarea
            id={`note-${field.key}`}
            value={texts[field.key]}
            onChange={(e) => setTexts((t) => ({ ...t, [field.key]: e.target.value }))}
            maxLength={NOTE_FIELD_MAX}
            className={field.key === "summary" ? "min-h-32" : "min-h-20"}
            aria-describedby={`note-${field.key}-hint`}
          />
          <p id={`note-${field.key}-hint`} className="text-xs text-muted-foreground">
            {field.hint}
          </p>
        </div>
      ))}

      <p className="text-xs text-muted-foreground">Write for the patient too: they read this note in the portal as soon as you sign it.</p>
      <FormError message={confirming ? "" : error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={pending}>
          {pending && !confirming ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          Save draft
        </Button>
        <Button
          type="button"
          disabled={pending}
          onClick={() => {
            setError("");
            setConfirming(true);
          }}
        >
          <Send aria-hidden /> Sign and share
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={onDone}>
          Close
        </Button>
      </div>

      <Dialog open={confirming} onOpenChange={(open) => !pending && setConfirming(open)}>
        <DialogContent size="sm">
          <DialogTitle>Sign and share this note?</DialogTitle>
          <DialogDescription>
            The patient can read it in the portal at once and gets an email that a note is ready. After signing, the note cannot be changed: you can only add a dated correction below it.
          </DialogDescription>
          <FormError message={error} />
          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
              Not yet
            </Button>
            <Button disabled={pending} onClick={() => save(true)}>
              {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Send aria-hidden />}
              Yes, sign and share
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

/* ------------------------------------------------------------------ the author's buttons under a note */

function MyNoteActions({ note, onEdit, busy }: { note: StaffNote; onEdit: () => void; busy: boolean }) {
  const router = useRouter();
  const [correcting, setCorrecting] = useState(false);
  const [text, setText] = useState("");
  const { pending, error, run } = useAction();

  if (!note.signed) {
    return (
      <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
        <Button size="sm" variant="soft" disabled={busy || pending} onClick={onEdit}>
          <PenLine aria-hidden /> Edit draft
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy || pending}
          onClick={() => {
            if (window.confirm("Delete this draft? This cannot be undone.")) run(() => deleteVisitNoteDraft(note.id), "Draft deleted", () => router.refresh());
          }}
        >
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />} Delete draft
        </Button>
        <FormError message={error} />
      </div>
    );
  }

  return (
    <div className="mt-4 border-t border-border pt-4">
      {correcting ? (
        <form
          noValidate
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => correctVisitNote({ noteId: note.id, text }), "Correction added", () => {
              setCorrecting(false);
              setText("");
              router.refresh();
            });
          }}
        >
          <Label htmlFor={`correction-${note.id}`}>Correction</Label>
          <Textarea id={`correction-${note.id}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={CORRECTION_MAX} className="min-h-20" />
          <p className="text-xs text-muted-foreground">Say what was wrong and what is right. The note above stays as it is, and the patient sees the correction with today&apos;s date.</p>
          <FormError message={error} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <PenLine aria-hidden />} Add correction
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setCorrecting(false)}>
              Close
            </Button>
          </div>
        </form>
      ) : (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setCorrecting(true)}>
          <PenLine aria-hidden /> Add a correction
        </Button>
      )}
    </div>
  );
}
