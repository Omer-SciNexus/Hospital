import { BedDouble, CalendarCheck, PenLine } from "lucide-react";
import { NOTE_FIELDS } from "@/config/notes";
import type { ShownNote } from "@/lib/notes/types";
import { Badge } from "@/components/ui/badge";

/**
 * One visit note: who wrote it, when, the four parts and any corrections below.
 * The same view for patients and staff, so both read exactly the same record.
 */
export function NoteView({ note, footer }: { note: ShownNote; footer?: React.ReactNode }) {
  const heading = note.stay ? `Discharge letter: ${note.stay}` : note.visit ? `Visit on ${note.visit}` : "Note without a visit";
  const Icon = note.stay ? BedDouble : CalendarCheck;
  return (
    <article aria-label={heading} className="rounded-2xl border border-border p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-bold">
            <Icon className="size-4 text-primary" aria-hidden />
            {heading}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {note.author} · {note.authorRole}
            {note.department ? ` · ${note.department}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 text-right">
          {!note.signed && <Badge variant="coral">Draft, only you can see it</Badge>}
          <p className="text-xs text-muted-foreground">{note.when}</p>
        </div>
      </header>

      <dl className="mt-4 space-y-4">
        {NOTE_FIELDS.map((field) =>
          note[field.key] ? (
            <div key={field.key}>
              <dt className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{field.label}</dt>
              <dd className="mt-1 text-sm whitespace-pre-line">{note[field.key]}</dd>
            </div>
          ) : null,
        )}
      </dl>

      {note.corrections.length > 0 && (
        <section aria-label="Corrections" className="mt-5 space-y-3 border-t border-border pt-4">
          {note.corrections.map((c) => (
            <div key={c.id} className="rounded-xl bg-amber-50 px-4 py-3 text-sm dark:bg-amber-950">
              <p className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-100">
                <PenLine className="size-4" aria-hidden /> Correction, {c.when}, by {c.author}
              </p>
              <p className="mt-1 whitespace-pre-line text-amber-950 dark:text-amber-50">{c.text}</p>
            </div>
          ))}
        </section>
      )}
      {footer}
    </article>
  );
}
